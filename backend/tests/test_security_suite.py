import base64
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

import uvicorn  # noqa: E402
from app.barcode_lookup import (  # noqa: E402
    OVERALL_DEADLINE_SEC,
    _is_allowed_external_url,
    _lookup_cache,
    _map_category_and_emoji,
    _noun_fallback_terms,
    lookup_external_barcode,
)
from app.main import app  # noqa: E402


def http_req(base: str, method: str, path: str, headers: dict | None = None, body=None):
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = Request(f"{base}{path}", data=data, headers=hdrs, method=method)
    try:
        with urlopen(req, timeout=10) as resp:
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
        cls.port = 18944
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

        # Configure initial shopkeeper auth once
        st, _, res = http_req(
            cls.base,
            "POST",
            "/api/auth/setup",
            body={"username": "shopowner", "password": "Dukaan#2026"},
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

    def test_01_auth_status_no_username_leak_and_protected_routes(self):
        st, hdrs, status_anon = http_req(self.base, "GET", "/api/auth/status")
        self.assertEqual(st, 200)
        self.assertTrue(status_anon["configured"])
        self.assertFalse(status_anon["authenticated"])
        self.assertIsNone(status_anon["username"])

        # Security headers verified (M6)
        hdrs_lower = {k.lower(): v for k, v in hdrs.items()}
        self.assertIn("strict-transport-security", hdrs_lower)
        self.assertEqual(hdrs_lower.get("x-content-type-options"), "nosniff")
        self.assertEqual(hdrs_lower.get("x-frame-options"), "DENY")
        self.assertEqual(hdrs_lower.get("cache-control"), "no-store")

        for ep in ["/api/bootstrap", "/api/dashboard", "/api/products", "/api/sales", "/api/customers", "/api/orders", "/api/expenses"]:
            code, _, _ = http_req(self.base, "GET", ep)
            self.assertEqual(code, 401, f"Expected 401 for unauthenticated {ep}")

        st_auth, _, status_ok = http_req(self.base, "GET", "/api/auth/status", headers=self.auth_hdr)
        self.assertEqual(st_auth, 200)
        self.assertTrue(status_ok["authenticated"])
        self.assertEqual(status_ok["username"], "shopowner")

    def test_02_weak_pin_rejected_and_spoofed_xff_cannot_bypass_lockout(self):
        st_weak, _, _ = http_req(
            self.base,
            "POST",
            "/api/auth/change-password",
            headers=self.auth_hdr,
            body={"current_password": "Dukaan#2026", "new_password": "1234"},
        )
        self.assertEqual(st_weak, 422)

        # Rotate spoofed X-Forwarded-For left-most IPs on each bad login -> per-account lockout still triggers (429)
        for idx in range(6):
            st, _, _ = http_req(
                self.base,
                "POST",
                "/api/auth/login",
                headers={"X-Forwarded-For": f"10.0.0.{idx + 1}"},
                body={"username": "shopowner", "password": "wrongpin99"},
            )
            self.assertEqual(st, 401, f"Attempt {idx} failed with {st}")

        st_locked, _, body_locked = http_req(
            self.base,
            "POST",
            "/api/auth/login",
            headers={"X-Forwarded-For": "198.51.100.77"},
            body={"username": "shopowner", "password": "Dukaan#2026"},
        )
        self.assertEqual(st_locked, 429, body_locked)

        # Session refresh works on existing valid token
        st_ref, _, ref_res = http_req(self.base, "POST", "/api/auth/refresh", headers=self.auth_hdr)
        self.assertEqual(st_ref, 200, ref_res)
        self.assertEqual(ref_res["status"], "refreshed")

    def test_03_xss_and_svg_data_uri_blocked(self):
        svg_b64 = base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').decode("ascii")
        bad_urls = [
            "javascript:alert(1)",
            "data:image/svg+xml;utf8,<svg><script>alert(1)</script></svg>",
            f"data:image/svg+xml;base64,{svg_b64}",
            "http://evil.example/img.png",
        ]
        for bad in bad_urls:
            st, _, _ = http_req(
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
            self.assertEqual(st, 422, f"Should reject {bad}")

        st_c, _, _ = http_req(
            self.base,
            "POST",
            "/api/customers",
            headers=self.auth_hdr,
            body={"name": "Bad", "phone": "9876543210", "avatar_url": f"data:image/svg+xml;base64,{svg_b64}"},
        )
        self.assertEqual(st_c, 422)

    def test_04_order_cogs_batch_preservation_and_price_sync(self):
        # Create item with Batch B1: qty=5, buy=50, sell=60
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

        # Stock-in Batch B2 at higher cost/sell: qty=5, buy=70, sell=85
        st_in, _, prod_after = http_req(
            self.base,
            "POST",
            f"/api/products/{pid}/stock-in",
            headers=self.auth_hdr,
            body={"qty": 5, "unit": "piece", "price_mode": "new_batch", "purchase_price": 70, "selling_price": 85},
        )
        self.assertEqual(st_in, 200, prod_after)

        # Create order for 5 pieces (should lock B1 buy=50 -> COGS=250)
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

        # Pack first -> deducts B1 cleanly and shifts Product to B2 (buy=70, sell=85)
        st_pk, _, _ = http_req(
            self.base, "PATCH", f"/api/orders/{oid}/status", headers=self.auth_hdr, body={"status": "packing"}
        )
        self.assertEqual(st_pk, 200)

        # Complete order WITHOUT items_override -> COGS must still equal 250.0 (not 350.0!) and batch_id == b1_id
        st_comp, _, comp = http_req(
            self.base, "POST", f"/api/orders/{oid}/complete", headers=self.auth_hdr, body={"payment_method": "cash"}
        )
        self.assertEqual(st_comp, 200, comp)
        self.assertEqual(comp["sale"]["cost_total"], 250.0, comp["sale"])
        self.assertEqual(comp["sale"]["items"][0]["batch_id"], b1_id, comp["sale"])

        # Edit price on remaining active batch B2 via PATCH -> sale must charge new price 90
        st_patch, _, patched = http_req(
            self.base,
            "PATCH",
            f"/api/products/{pid}",
            headers=self.auth_hdr,
            body={"selling_price": 90, "purchase_price": 72},
        )
        self.assertEqual(st_patch, 200, patched)
        self.assertEqual(patched["batches"][0]["selling_price"], 90.0)

        st_sale, _, sale_res = http_req(
            self.base,
            "POST",
            "/api/sales",
            headers=self.auth_hdr,
            body={"payment_method": "cash", "items": [{"product_id": pid, "qty_input": 1, "unit_input": "piece"}]},
        )
        self.assertEqual(st_sale, 200, sale_res)
        self.assertEqual(sale_res["total_amount"], 90.0)

    def test_05_duplicate_customer_conflict_and_sales_pagination(self):
        st1, _, _ = http_req(
            self.base,
            "POST",
            "/api/customers",
            headers=self.auth_hdr,
            body={"name": "Kiran", "phone": "9123456789"},
        )
        self.assertEqual(st1, 200)
        st2, _, _ = http_req(
            self.base,
            "POST",
            "/api/customers",
            headers=self.auth_hdr,
            body={"name": "Kiran 2", "phone": "9123456789"},
        )
        self.assertIn(st2, (400, 409))

        from app.database import SessionLocal
        from app.routers.customers import get_or_create_customer

        db = SessionLocal()
        try:
            c1 = get_or_create_customer(db, name="Concurrent User", phone="9000112233")
            c2 = get_or_create_customer(db, name="Concurrent User", phone="9000112233")
            self.assertEqual(c1.id, c2.id)
            db.commit()
        finally:
            db.close()

        st_pg, _, paged = http_req(self.base, "GET", "/api/sales?limit=1&offset=0", headers=self.auth_hdr)
        self.assertEqual(st_pg, 200)
        self.assertLessEqual(len(paged), 1)

    def test_06_expense_soft_delete_audit_and_pin_protected_reset(self):
        st_e, _, exp = http_req(
            self.base,
            "POST",
            "/api/expenses",
            headers=self.auth_hdr,
            body={"title": "Audit Chai", "category": "Tea", "amount": 40},
        )
        self.assertEqual(st_e, 200)
        eid = exp["id"]

        st_d, _, del_res = http_req(self.base, "DELETE", f"/api/expenses/{eid}", headers=self.auth_hdr)
        self.assertEqual(st_d, 200)
        self.assertTrue(del_res["soft_deleted"])
        self.assertEqual(del_res["deleted_by"], "shopowner")

        _, _, active_list = http_req(self.base, "GET", "/api/expenses", headers=self.auth_hdr)
        self.assertFalse(any(x["id"] == eid for x in active_list))
        _, _, audit_list = http_req(self.base, "GET", "/api/expenses?include_deleted=true", headers=self.auth_hdr)
        self.assertTrue(any(x["id"] == eid and x["deleted_by"] == "shopowner" for x in audit_list))

        # Reset without PIN must be rejected (401)
        reset_hdrs = {**self.auth_hdr, "X-DukaanOS-Confirm": "reset"}
        st_no_pin, _, _ = http_req(self.base, "POST", "/api/shop/demo-reset", headers=reset_hdrs, body={})
        self.assertEqual(st_no_pin, 401)

        st_bad_pin, _, _ = http_req(
            self.base, "POST", "/api/shop/demo-reset", headers=reset_hdrs, body={"current_password": "wrong"}
        )
        self.assertEqual(st_bad_pin, 401)

        # Valid PIN succeeds, zeros accounts, preserves custom barcode product
        st_ok, _, ok_res = http_req(
            self.base,
            "POST",
            "/api/shop/demo-reset",
            headers=reset_hdrs,
            body={"current_password": "Dukaan#2026"},
        )
        self.assertEqual(st_ok, 200, ok_res)
        self.assertEqual(ok_res["status"], "reset_complete")
        self.assertGreaterEqual(ok_res["products_preserved"], 37)

        _, _, bc = http_req(self.base, "GET", "/api/products/barcode-lookup/8904132963696", headers=self.auth_hdr)
        self.assertTrue(bc["found_in_db"])

    def test_07_barcode_allowlist_and_timeout_resilience(self):
        self.assertFalse(_is_allowed_external_url("http://world.openfoodfacts.org/api/v2/product/123.json"))
        self.assertFalse(_is_allowed_external_url("http://169.254.169.254/latest/meta-data/"))
        self.assertFalse(_is_allowed_external_url("https://evil.example/payload.json"))
        self.assertTrue(_is_allowed_external_url("https://world.openfoodfacts.org/api/v2/product/123.json"))
        self.assertTrue(_is_allowed_external_url("https://en.wikipedia.org/w/api.php?action=query"))

        self.assertLessEqual(OVERALL_DEADLINE_SEC, 6.0)
        self.assertEqual(_map_category_and_emoji("Goldex ballpen"), ("Stationery & General", "🖊️"))
        self.assertIn("ballpoint pen", _noun_fallback_terms("Goldex ballpen"))

        _lookup_cache.pop("8909998887776", None)
        with patch("app.barcode_lookup._fetch_json", return_value=(None, True)):
            res = lookup_external_barcode("8909998887776")
            self.assertIsNone(res)
            self.assertNotIn("8909998887776", _lookup_cache)


if __name__ == "__main__":
    unittest.main(verbosity=2)
