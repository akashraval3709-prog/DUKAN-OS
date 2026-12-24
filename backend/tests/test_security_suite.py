import base64
from datetime import datetime, timedelta, timezone
import http.client
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TMP_DB_FD, TMP_DB_PATH = tempfile.mkstemp(prefix="dukanos_sec_suite_", suffix=".db")
os.close(TMP_DB_FD)
os.environ["DATABASE_URL"] = f"sqlite:///{TMP_DB_PATH}"
os.environ["ALLOWED_ORIGINS"] = "https://dukan-os.pages.dev"
os.environ["KEEP_ALIVE_ENABLED"] = "false"
os.environ["TRUSTED_PROXY_COUNT"] = "1"
os.environ["SETUP_TOKEN"] = "init-secret-9988"

import uvicorn  # noqa: E402
from app.auth import PBKDF2_ITERATIONS, hash_secret  # noqa: E402
from app.barcode_lookup import (  # noqa: E402
    OVERALL_DEADLINE_SEC,
    _is_allowed_external_url,
    _lookup_cache,
    _map_category_and_emoji,
    _noun_fallback_terms,
    lookup_external_barcode,
)
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AuthSession, ShopProfile  # noqa: E402
from app.routers.customers import get_or_create_customer  # noqa: E402


def http_req(base: str, method: str, path: str, headers: dict | None = None, body=None):
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = Request(f"{base}{path}", data=data, headers=hdrs, method=method)
    try:
        with urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, dict(resp.headers), (json.loads(raw) if raw else {})
    except HTTPError as err:
        with err:
            raw = err.read().decode("utf-8")
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = raw
            return err.code, dict(err.headers), parsed


class DukaanOSSecurityTestSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = 18945
        config = uvicorn.Config(app, host="127.0.0.1", port=cls.port, log_level="error")
        cls.server = uvicorn.Server(config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}"
        for _ in range(40):
            try:
                st, _, _ = http_req(cls.base, "GET", "/api/shop/health")
                if st == 200:
                    break
            except Exception:
                time.sleep(0.1)

        # Verify H4: setup requires exact SETUP_TOKEN before succeeding
        prev_tok = os.environ.pop("SETUP_TOKEN", None)
        st_no_env, _, _ = http_req(
            cls.base,
            "POST",
            "/api/auth/setup",
            body={"username": "shopowner", "password": "Dukaan#2026", "setup_token": "anything"},
        )
        assert st_no_env == 503, st_no_env
        os.environ["SETUP_TOKEN"] = prev_tok

        st_bad_tok, _, _ = http_req(
            cls.base,
            "POST",
            "/api/auth/setup",
            body={"username": "shopowner", "password": "Dukaan#2026", "setup_token": "wrong"},
        )
        assert st_bad_tok == 403, st_bad_tok

        st, _, res = http_req(
            cls.base,
            "POST",
            "/api/auth/setup",
            body={"username": "shopowner", "password": "Dukaan#2026", "setup_token": "init-secret-9988"},
        )
        assert st == 200, res
        cls.token = res["token"]
        cls.auth_hdr = {"Authorization": f"Bearer {cls.token}"}

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.thread.join(timeout=3)
        try:
            os.unlink(TMP_DB_PATH)
        except OSError:
            pass

    def test_01_public_endpoints_minimized_and_headers_hardened(self):
        # L2: /health only returns status: ok; /storefront omits exact stock_qty
        st_h, hdrs, health = http_req(self.base, "GET", "/api/shop/health")
        self.assertEqual(st_h, 200)
        self.assertEqual(health, {"status": "ok"})

        hdrs_lower = {k.lower(): v for k, v in hdrs.items()}
        self.assertIn("strict-transport-security", hdrs_lower)
        self.assertEqual(hdrs_lower.get("x-content-type-options"), "nosniff")
        self.assertEqual(hdrs_lower.get("x-frame-options"), "DENY")
        self.assertEqual(hdrs_lower.get("cache-control"), "no-store")

        st_sf, _, sf = http_req(self.base, "GET", "/api/shop/storefront")
        self.assertEqual(st_sf, 200)
        first_prod = sf["products"][0]
        self.assertIn("in_stock", first_prod)
        self.assertIn("low_stock", first_prod)
        self.assertNotIn("stock_qty", first_prod)

        # Auth status does not leak owner username when anonymous
        st_a, _, status_anon = http_req(self.base, "GET", "/api/auth/status")
        self.assertEqual(st_a, 200)
        self.assertIsNone(status_anon["username"])

        for ep in ["/api/bootstrap", "/api/dashboard", "/api/products", "/api/sales", "/api/customers", "/api/orders", "/api/expenses"]:
            code, _, _ = http_req(self.base, "GET", ep)
            self.assertEqual(code, 401, f"Expected 401 for unauthenticated {ep}")

    def test_02_pin_strength_600k_pbkdf2_and_isolated_pair_lockout(self):
        self.assertEqual(PBKDF2_ITERATIONS, 600_000)

        # M1: Reject 4-digit PIN (2580), short password (abc1234), sequence (123456)
        for weak in ("2580", "123456", "654321", "111111", "abc1234"):
            st_weak, _, _ = http_req(
                self.base,
                "POST",
                "/api/auth/change-password",
                headers=self.auth_hdr,
                body={"current_password": "Dukaan#2026", "new_password": weak},
            )
            self.assertEqual(st_weak, 422, f"Weak secret {weak} should be rejected")

        # Legacy 180k hash still verifies and transparently upgrades to 600k on login
        db = SessionLocal()
        try:
            shop = db.query(ShopProfile).first()
            import hashlib
            salt = "00112233445566778899aabbccddeeff"
            dk = hashlib.pbkdf2_hmac("sha256", b"258091", bytes.fromhex(salt), 180_000)
            shop.owner_pin_hash = f"pbkdf2_sha256$180000${salt}${dk.hex()}"
            db.commit()
        finally:
            db.close()

        st_leg, _, leg_res = http_req(
            self.base,
            "POST",
            "/api/auth/login",
            headers={"X-Forwarded-For": "203.0.113.10"},
            body={"username": "shopowner", "password": "258091"},
        )
        self.assertEqual(st_leg, 200, leg_res)

        db = SessionLocal()
        try:
            shop = db.query(ShopProfile).first()
            self.assertTrue(shop.owner_pin_hash.startswith("pbkdf2_sha256$600000$"))
            shop.owner_pin_hash = hash_secret("Dukaan#2026")
            db.commit()
        finally:
            db.close()

        # M2: Attacker IP (198.51.100.10) gets locked after 5 bad guesses, BUT owner IP (203.0.113.50) still logs in!
        for _ in range(5):
            st_bad, _, _ = http_req(
                self.base,
                "POST",
                "/api/auth/login",
                headers={"X-Forwarded-For": "198.51.100.10"},
                body={"username": "shopowner", "password": "wrong999"},
            )
            self.assertEqual(st_bad, 401)

        st_att_locked, _, _ = http_req(
            self.base,
            "POST",
            "/api/auth/login",
            headers={"X-Forwarded-For": "198.51.100.10"},
            body={"username": "shopowner", "password": "Dukaan#2026"},
        )
        self.assertEqual(st_att_locked, 429)

        st_owner_ok, _, _ = http_req(
            self.base,
            "POST",
            "/api/auth/login",
            headers={"X-Forwarded-For": "203.0.113.50"},
            body={"username": "shopowner", "password": "Dukaan#2026"},
        )
        self.assertEqual(st_owner_ok, 200)

    def test_03_chunked_body_size_limit_enforced(self):
        # M4: Chunked POST > 512 KB without Content-Length must be rejected with 413
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        try:
            part = b"a" * (128 * 1024)
            chunks = (c for c in (b'{"name_en":"', part, part, part, part, part, b'"}'))
            try:
                conn.request(
                    "POST",
                    "/api/products",
                    body=chunks,
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": f"Bearer {self.token}",
                        "Transfer-Encoding": "chunked",
                    },
                    encode_chunked=True,
                )
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            resp = conn.getresponse()
            raw = resp.read()
            self.assertEqual(resp.status, 413, raw)
        finally:
            conn.close()

    def test_04_xss_svg_blocked_and_order_cogs_batch_preserved(self):
        svg_b64 = base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').decode("ascii")
        for bad in (
            "javascript:alert(1)",
            "data:image/svg+xml;utf8,<svg><script>alert(1)</script></svg>",
            f"data:image/svg+xml;base64,{svg_b64}",
        ):
            st_x, _, _ = http_req(
                self.base,
                "POST",
                "/api/products",
                headers=self.auth_hdr,
                body={
                    "name_gu": "ટેસ્ટ",
                    "name_en": "Test Item",
                    "category": "Dairy & Daily",
                    "base_unit": "piece",
                    "selling_price": 20,
                    "purchase_price": 15,
                    "stock_qty": 5,
                    "image_url": bad,
                },
            )
            self.assertEqual(st_x, 422)

        st, _, prod = http_req(
            self.base,
            "POST",
            "/api/products",
            headers=self.auth_hdr,
            body={
                "barcode": "8904132963696",
                "name_gu": "કલીનર સાબુ",
                "name_en": "Reliance Bath Soap",
                "category": "Personal Care & Soap",
                "base_unit": "piece",
                "selling_price": 60,
                "purchase_price": 50,
                "stock_qty": 5,
                "image_url": "https://images.openbeautyfacts.org/images/products/soap.jpg",
            },
        )
        self.assertEqual(st, 200, prod)
        pid = prod["id"]
        b1_id = prod["batches"][0]["id"]

        st_in, _, _ = http_req(
            self.base,
            "POST",
            f"/api/products/{pid}/stock-in",
            headers=self.auth_hdr,
            body={"qty": 5, "unit": "piece", "price_mode": "new_batch", "purchase_price": 70, "selling_price": 85},
        )
        self.assertEqual(st_in, 200)

        st_o, _, ord_res = http_req(
            self.base,
            "POST",
            "/api/orders",
            headers=self.auth_hdr,
            body={
                "customer_name": "Ramesh Patel",
                "customer_phone": "9988776655",
                "items": [{"product_id": pid, "qty_input": 5, "unit_input": "piece"}],
            },
        )
        self.assertEqual(st_o, 200, ord_res)
        oid = ord_res["id"]

        st_pk, _, _ = http_req(
            self.base, "PATCH", f"/api/orders/{oid}/status", headers=self.auth_hdr, body={"status": "packing"}
        )
        self.assertEqual(st_pk, 200)

        st_comp, _, comp = http_req(
            self.base, "POST", f"/api/orders/{oid}/complete", headers=self.auth_hdr, body={"payment_method": "cash"}
        )
        self.assertEqual(st_comp, 200, comp)
        self.assertEqual(comp["sale"]["cost_total"], 250.0)
        self.assertEqual(comp["sale"]["items"][0]["batch_id"], b1_id)

        # M6: lookupCustomerByPhone detects existing owner of phone even with +91 formatting
        st_lu, _, lu = http_req(self.base, "GET", "/api/customers/by-phone/%2B919988776655", headers=self.auth_hdr)
        self.assertEqual(st_lu, 200)
        self.assertTrue(lu["found"])
        self.assertEqual(lu["customer"]["name"], "Ramesh Patel")

    def test_05_idempotent_customer_and_30d_absolute_session_cap(self):
        db = SessionLocal()
        try:
            c1 = get_or_create_customer(db, name="Concurrent User", phone="9000112233")
            c2 = get_or_create_customer(db, name="Concurrent User", phone="+91 9000112233")
            self.assertEqual(c1.id, c2.id)
            db.commit()
        finally:
            db.close()

        # L1: Absolute 30-day cap invalidates session even if idle expires_at is future
        st_log, _, lres = http_req(
            self.base,
            "POST",
            "/api/auth/login",
            headers={"X-Forwarded-For": "203.0.113.88"},
            body={"username": "shopowner", "password": "Dukaan#2026"},
        )
        self.assertEqual(st_log, 200)
        cap_hdr = {"Authorization": f"Bearer {lres['token']}"}

        import hashlib
        tok_hash = hashlib.sha256(lres["token"].encode("utf-8")).hexdigest()
        db = SessionLocal()
        try:
            sess = db.query(AuthSession).filter(AuthSession.token_hash == tok_hash).first()
            sess.abs_expires_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)
            db.commit()
        finally:
            db.close()

        st_exp, _, _ = http_req(self.base, "POST", "/api/auth/refresh", headers=cap_hdr)
        self.assertEqual(st_exp, 401)

    def test_06_pin_verify_lockout_revokes_session_and_audit_reset(self):
        # M3: 5 wrong PINs on demo-reset/change-password must revoke that session token!
        st_log, _, lres = http_req(
            self.base,
            "POST",
            "/api/auth/login",
            headers={"X-Forwarded-For": "203.0.113.99"},
            body={"username": "shopowner", "password": "Dukaan#2026"},
        )
        self.assertEqual(st_log, 200)
        victim_hdr = {"Authorization": f"Bearer {lres['token']}", "X-DukaanOS-Confirm": "reset"}

        for _ in range(5):
            st_w, _, _ = http_req(
                self.base,
                "POST",
                "/api/shop/demo-reset",
                headers=victim_hdr,
                body={"current_password": "wrongpin"},
            )
            self.assertEqual(st_w, 401)

        # Stolen session token is now permanently revoked (401 on normal dashboard endpoint)
        st_rev, _, _ = http_req(
            self.base, "GET", "/api/dashboard", headers={"Authorization": f"Bearer {lres['token']}"}
        )
        self.assertEqual(st_rev, 401)

        # Clear pin_verify counter as real owner after valid delay/reset in DB, then test Expense audit & Reset
        from app.models import RateLimitCounter
        db = SessionLocal()
        try:
            db.query(RateLimitCounter).filter(RateLimitCounter.key == "pin_verify:shopowner").delete()
            db.commit()
        finally:
            db.close()

        st_e, _, exp = http_req(
            self.base,
            "POST",
            "/api/expenses",
            headers=self.auth_hdr,
            body={"title": "Audit Chai", "category": "Tea", "amount": 40},
        )
        self.assertEqual(st_e, 200)
        st_d, _, del_res = http_req(self.base, "DELETE", f"/api/expenses/{exp['id']}", headers=self.auth_hdr)
        self.assertEqual(st_d, 200)
        self.assertTrue(del_res["soft_deleted"])

        reset_hdrs = {**self.auth_hdr, "X-DukaanOS-Confirm": "reset"}
        st_ok, _, ok_res = http_req(
            self.base,
            "POST",
            "/api/shop/demo-reset",
            headers=reset_hdrs,
            body={"current_password": "Dukaan#2026"},
        )
        self.assertEqual(st_ok, 200, ok_res)
        self.assertGreaterEqual(ok_res["products_preserved"], 37)

    def test_07_barcode_allowlist_and_timeout_resilience(self):
        self.assertFalse(_is_allowed_external_url("http://world.openfoodfacts.org/api/v2/product/123.json"))
        self.assertFalse(_is_allowed_external_url("http://169.254.169.254/latest/meta-data/"))
        self.assertTrue(_is_allowed_external_url("https://world.openfoodfacts.org/api/v2/product/123.json"))
        self.assertLessEqual(OVERALL_DEADLINE_SEC, 6.0)
        self.assertEqual(_map_category_and_emoji("Goldex ballpen"), ("Stationery & General", "🖊️"))
        self.assertIn("ballpoint pen", _noun_fallback_terms("Goldex ballpen"))

        _lookup_cache.pop("8909998887776", None)
        with patch("app.barcode_lookup._fetch_json", return_value=(None, True)):
            self.assertIsNone(lookup_external_barcode("8909998887776"))
            self.assertNotIn("8909998887776", _lookup_cache)


if __name__ == "__main__":
    unittest.main(verbosity=2)
