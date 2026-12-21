import json
import re
import time
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

SAFE_BARCODE_RE = re.compile(r"^[0-9A-Za-z\-]{4,32}$")
NUMERIC_BARCODE_RE = re.compile(r"^[0-9]{6,14}$")
EXTERNAL_TIMEOUT_SEC = 4.5
CACHE_TTL_SEC = 60 * 60 * 12  # 12 hours

_cache_lock = Lock()
_lookup_cache: dict[str, tuple[float, dict | None]] = {}


def _clean_display_case(text: str) -> str:
    trimmed = str(text or "").strip()
    if not trimmed:
        return ""
    if trimmed == trimmed.lower():
        return trimmed.title()
    return trimmed


def _map_category_and_emoji(raw_text: str) -> tuple[str, str]:
    hay = raw_text.lower()
    if re.search(r"(soap|shampoo|conditioner|lotion|cream|lip|balm|face|body|hair|cosmetic|beauty|toothpaste|toothbrush|deodorant|perfume|sabun|personal)", hay):
        if re.search(r"(toothbrush|toothpaste)", hay):
            return "Personal Care & Soap", "🪥"
        if re.search(r"(shampoo|lotion|cream|conditioner|oil|serum)", hay):
            return "Personal Care & Soap", "🧴"
        return "Personal Care & Soap", "🧼"
    if re.search(r"(phenyl|cleaner|detergent|wash|bleach|dish|broom|mop|household|cleaning|sanitizer|floor|fabric)", hay):
        return "Household & Cleaning", "🧹"
    if re.search(r"(oil|ghee|butter-oil|sunflower|groundnut|mustard-oil|tel)", hay):
        return "Oil & Ghee", "🫗"
    if re.search(r"(almond|cashew|raisin|pistachio|walnut|nut|dry-fruit|badam|kaju|pista)", hay):
        return "Dry Fruits", "🥜"
    if re.search(r"(spice|masala|turmeric|chilli|cumin|salt|sugar|jaggery|pepper|condiment)", hay):
        return "Spices & Staples", "🧂"
    if re.search(r"(rice|wheat|flour|atta|besan|dal|lentil|grain|poha|suji|rava|pulse)", hay):
        return "Grains & Dal", "🌾"
    if re.search(r"(chocolate|candy|sweet|biscuit|cookie|snack|chips|noodle|maggi|namkeen|wafer|cake|cola|soda|drink|juice|beverage)", hay):
        return "Sweets & Snacks", "🍫"
    if re.search(r"(milk|dairy|butter|cheese|curd|tea|coffee)", hay):
        return "Dairy & Daily", "🥛"
    return "Dairy & Daily", "🛒"


def _guess_unit(quantity_text: str, category: str) -> str:
    q = str(quantity_text or "").lower().strip()
    if re.search(r"\b1(\.0)?\s*(l|litre|liter)\b", q):
        return "litre"
    if re.search(r"\b1(\.0)?\s*(kg|kilo)\b", q):
        return "kg"
    if category in ("Personal Care & Soap", "Household & Cleaning") and re.search(r"(bottle|soap|bar|tube|jar|ml)", q):
        return "piece"
    return "packet"


def _safe_https_image(url: str) -> str:
    clean = str(url or "").strip()
    if clean.startswith("https://"):
        return clean[:500]
    if clean.startswith("http://"):
        return ("https://" + clean[7:])[:500]
    return ""


def _fetch_json(url: str) -> dict | None:
    req = Request(
        url,
        headers={
            "User-Agent": "DukaanOS-GroceryPOS/2.5 (https://dukan-os.pages.dev)",
            "Accept": "application/json",
        },
    )
    try:
        with urlopen(req, timeout=EXTERNAL_TIMEOUT_SEC) as resp:
            if getattr(resp, "status", 200) != 200:
                return None
            raw = resp.read(512 * 1024).decode("utf-8", errors="ignore")
            return json.loads(raw)
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, ValueError):
        return None


def _parse_open_facts(code: str, data: dict, source_label: str, default_hint: str = "") -> dict | None:
    if not data or data.get("status") != 1 or not isinstance(data.get("product"), dict):
        return None
    p = data["product"]
    raw_name = _clean_display_case(p.get("product_name_en") or p.get("product_name") or "")
    brand = str(p.get("brands") or "").split(",")[0].strip()
    qty = str(p.get("quantity") or "").strip()
    cats_text = str(p.get("categories") or "").strip()
    tags_text = " ".join(p.get("categories_tags") or [])
    image_url = _safe_https_image(
        p.get("image_front_small_url") or p.get("image_front_url") or p.get("image_url") or ""
    )

    if not raw_name and not brand:
        return None

    display_name = raw_name or brand
    if brand and raw_name and brand.lower() not in raw_name.lower():
        display_name = f"{brand} {raw_name}"
    if qty and qty.lower() not in display_name.lower():
        display_name = f"{display_name} ({qty})"

    category, emoji = _map_category_and_emoji(f"{default_hint} {tags_text} {cats_text} {display_name}")
    return {
        "code": str(data.get("code") or code),
        "name_en": display_name[:140],
        "product_name": raw_name[:120],
        "brand": brand[:80],
        "quantity": qty[:40],
        "categories": cats_text[:140],
        "category": category,
        "emoji": emoji,
        "base_unit": _guess_unit(qty, category),
        "image_url": image_url,
        "source": source_label,
    }


def _parse_upcitemdb(code: str, data: dict) -> dict | None:
    if not data or data.get("code") != "OK":
        return None
    items = data.get("items")
    if not isinstance(items, list) or not items:
        return None
    item = items[0]
    raw_name = _clean_display_case(item.get("title") or "")
    brand = str(item.get("brand") or "").strip()
    cats_text = str(item.get("category") or "").strip()
    size_qty = str(item.get("size") or item.get("weight") or "").strip()
    images = item.get("images") or []
    image_url = _safe_https_image(images[0]) if isinstance(images, list) and images else ""

    if not raw_name and not brand:
        return None

    display_name = raw_name or brand
    if brand and raw_name and brand.lower() not in raw_name.lower():
        display_name = f"{brand} {raw_name}"

    category, emoji = _map_category_and_emoji(f"{cats_text} {display_name}")
    return {
        "code": str(item.get("ean") or item.get("upc") or code),
        "name_en": display_name[:140],
        "product_name": raw_name[:120],
        "brand": brand[:80],
        "quantity": size_qty[:40],
        "categories": cats_text[:140],
        "category": category,
        "emoji": emoji,
        "base_unit": _guess_unit(size_qty, category),
        "image_url": image_url,
        "source": "UPCitemdb",
    }


def lookup_external_barcode(code: str) -> dict | None:
    """
    Waterfall lookup across food, personal care, household, and general retail APIs:
      1. Open Food Facts (v2)
      2. Open Beauty Facts (v2)  -> soaps, shampoos, creams, cosmetics
      3. Open Products Facts (v2) -> household cleaners, phenyl, detergents, general
      4. UPCitemdb Trial API      -> general retail items fallback
    """
    clean = str(code or "").strip()
    if not NUMERIC_BARCODE_RE.match(clean):
        return None

    now = time.monotonic()
    with _cache_lock:
        cached = _lookup_cache.get(clean)
        if cached and (now - cached[0]) < CACHE_TTL_SEC:
            return cached[1]

    safe_code = quote(clean, safe="")
    result: dict | None = None

    open_facts_chain = [
        (f"https://world.openfoodfacts.org/api/v2/product/{safe_code}.json", "Open Food Facts", ""),
        (
            f"https://world.openbeautyfacts.org/api/v2/product/{safe_code}.json",
            "Open Beauty Facts",
            "soap shampoo cosmetic beauty personal care",
        ),
        (
            f"https://world.openproductsfacts.org/api/v2/product/{safe_code}.json",
            "Open Products Facts",
            "household cleaner detergent",
        ),
    ]

    for url, label, hint in open_facts_chain:
        payload = _fetch_json(url)
        parsed = _parse_open_facts(clean, payload or {}, label, hint)
        if parsed:
            result = parsed
            break

    if not result:
        upc_payload = _fetch_json(f"https://api.upcitemdb.com/prod/trial/lookup?upc={safe_code}")
        result = _parse_upcitemdb(clean, upc_payload or {})

    with _cache_lock:
        if len(_lookup_cache) > 1000:
            stale = [k for k, (ts, _) in _lookup_cache.items() if (now - ts) >= CACHE_TTL_SEC]
            for k in stale[:300]:
                del _lookup_cache[k]
        _lookup_cache[clean] = (now, result)

    return result


_search_cache_lock = Lock()
_search_cache: dict[str, tuple[float, list[dict]]] = {}
SEARCH_CACHE_TTL_SEC = 60 * 60 * 6  # 6 hours


def search_external_products_by_name(query: str) -> list[dict]:
    """Search Open Food Facts / Open Beauty Facts / Open Products Facts by product name and return photo matches."""
    clean_q = re.sub(r"\s+", " ", str(query or "").strip())
    if len(clean_q) < 2 or len(clean_q) > 80:
        return []

    cache_key = clean_q.lower()
    now = time.monotonic()
    with _search_cache_lock:
        cached = _search_cache.get(cache_key)
        if cached and (now - cached[0]) < SEARCH_CACHE_TTL_SEC:
            return cached[1]

    encoded_q = quote(clean_q, safe="")
    fields = "code,product_name,product_name_en,brands,quantity,image_front_small_url,image_front_url,image_url,categories_tags"
    sources = [
        (
            f"https://world.openfoodfacts.org/cgi/search.pl?search_terms={encoded_q}&search_simple=1&action=process&json=1&page_size=5&fields={fields}",
            "Open Food Facts",
            "",
        ),
        (
            f"https://world.openbeautyfacts.org/cgi/search.pl?search_terms={encoded_q}&search_simple=1&action=process&json=1&page_size=5&fields={fields}",
            "Open Beauty Facts",
            "soap shampoo cosmetic beauty personal care lip balm",
        ),
        (
            f"https://world.openproductsfacts.org/cgi/search.pl?search_terms={encoded_q}&search_simple=1&action=process&json=1&page_size=4&fields={fields}",
            "Open Products Facts",
            "household cleaner detergent",
        ),
    ]

    matches: list[dict] = []
    seen_imgs: set[str] = set()

    for url, label, hint in sources:
        if len(matches) >= 6:
            break
        data = _fetch_json(url)
        products = (data or {}).get("products") if isinstance(data, dict) else None
        if not isinstance(products, list):
            continue

        for p in products:
            if not isinstance(p, dict):
                continue
            img = _safe_https_image(
                p.get("image_front_small_url") or p.get("image_front_url") or p.get("image_url") or ""
            )
            if not img or img in seen_imgs:
                continue
            raw_name = _clean_display_case(p.get("product_name_en") or p.get("product_name") or "")
            brand = str(p.get("brands") or "").split(",")[0].strip()
            qty = str(p.get("quantity") or "").strip()
            if not raw_name and not brand:
                continue

            display_name = raw_name or brand
            if brand and raw_name and brand.lower() not in raw_name.lower():
                display_name = f"{brand} {raw_name}"
            if qty and qty.lower() not in display_name.lower():
                display_name = f"{display_name} ({qty})"

            tags_text = " ".join(p.get("categories_tags") or [])
            category, emoji = _map_category_and_emoji(f"{hint} {tags_text} {display_name}")

            seen_imgs.add(img)
            matches.append(
                {
                    "code": str(p.get("code") or ""),
                    "name_en": display_name[:120],
                    "brand": brand[:60],
                    "quantity": qty[:32],
                    "category": category,
                    "emoji": emoji,
                    "image_url": img,
                    "source": label,
                }
            )
            if len(matches) >= 6:
                break

    with _search_cache_lock:
        if len(_search_cache) > 500:
            stale = [k for k, (ts, _) in _search_cache.items() if (now - ts) >= SEARCH_CACHE_TTL_SEC]
            for k in stale[:200]:
                del _search_cache[k]
        _search_cache[cache_key] = (now, matches)

    return matches

