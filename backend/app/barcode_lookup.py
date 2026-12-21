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

_search_cache_lock = Lock()
_search_cache: dict[str, tuple[float, list[dict]]] = {}
SEARCH_CACHE_TTL_SEC = 60 * 60 * 6  # 6 hours


def _clean_display_case(text: str) -> str:
    trimmed = str(text or "").strip()
    if not trimmed:
        return ""
    if trimmed == trimmed.lower():
        return trimmed.title()
    return trimmed


def _map_category_and_emoji(raw_text: str) -> tuple[str, str]:
    hay = raw_text.lower()
    if re.search(r"\b(ballpen|ball\s*pen|pen|pencil|notebook|diary|register|eraser|sharpener|ruler|marker|highlighter|stapler|tape|glue|stationery|cello\s*pen|reynolds|goldex)\b", hay):
        return "Stationery & General", "🖊️"
    if re.search(r"\b(battery|cell|bulb|led\s*bulb|tube\s*light|charger|cable|plug|extension|switch|torch|eveready|duracell)\b", hay):
        return "Electrical & Home", "🔋"
    if re.search(r"\b(agarbatti|incense|dhoop|kapoor|camphor|diya|wick|matchbox|machis|pooja|puja|kumkum|chandan)\b", hay):
        return "Pooja & Festive", "🪔"
    if re.search(r"\b(soap|shampoo|conditioner|lotion|cream|lip|balm|lip\s*guard|lipstick|face\s*wash|body|hair\s*oil|cosmetic|beauty|toothpaste|toothbrush|deodorant|perfume|sabu|sabun|personal\s*care)\b", hay):
        if re.search(r"\b(toothbrush|toothpaste)\b", hay):
            return "Personal Care & Soap", "🪥"
        if re.search(r"\b(lip|balm|lipstick|guard)\b", hay):
            return "Personal Care & Soap", "💄"
        if re.search(r"\b(shampoo|lotion|cream|conditioner|serum|oil)\b", hay):
            return "Personal Care & Soap", "🧴"
        return "Personal Care & Soap", "🧼"
    if re.search(r"\b(phenyl|cleaner|detergent|wash|bleach|dish|broom|mop|household|cleaning|sanitizer|floor|fabric|harpic|lizol|vim)\b", hay):
        return "Household & Cleaning", "🧹"
    if re.search(r"\b(oil|ghee|butter-oil|sunflower|groundnut|mustard-oil|tel)\b", hay):
        return "Oil & Ghee", "🫗"
    if re.search(r"\b(almond|cashew|raisin|pistachio|walnut|nut|dry-fruit|badam|kaju|pista|kismis|akhrot)\b", hay):
        return "Dry Fruits", "🥜"
    if re.search(r"\b(spice|masala|turmeric|chilli|cumin|salt|sugar|jaggery|pepper|condiment|haldi|jeera|rai)\b", hay):
        return "Spices & Staples", "🧂"
    if re.search(r"\b(rice|wheat|flour|atta|besan|dal|lentil|grain|poha|suji|rava|pulse)\b", hay):
        return "Grains & Dal", "🌾"
    if re.search(r"\b(chocolate|candy|sweet|biscuit|cookie|snack|chips|wafer|noodle|maggi|namkeen|cake|cola|soda|drink|juice|beverage)\b", hay):
        return "Sweets & Snacks", "🍫"
    if re.search(r"\b(milk|dairy|butter|cheese|curd|tea|coffee)\b", hay):
        return "Dairy & Daily", "🥛"
    return "Dairy & Daily", "🛒"


def _guess_unit(quantity_text: str, category: str) -> str:
    q = str(quantity_text or "").lower().strip()
    if re.search(r"\b1(\.0)?\s*(l|litre|liter)\b", q):
        return "litre"
    if re.search(r"\b1(\.0)?\s*(kg|kilo)\b", q):
        return "kg"
    if category in ("Stationery & General", "Electrical & Home", "Pooja & Festive"):
        return "piece"
    if category in ("Personal Care & Soap", "Household & Cleaning") and re.search(r"(bottle|soap|bar|tube|jar|ml|stick)", q):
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
            "User-Agent": "DukaanOS-GroceryPOS/2.6 (https://dukan-os.pages.dev)",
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
      2. Open Beauty Facts (v2)   -> soaps, shampoos, creams, cosmetics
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


def _append_open_facts_search(matches: list[dict], seen_imgs: set[str], search_term: str):
    encoded_q = quote(search_term, safe="")
    fields = "code,product_name,product_name_en,brands,quantity,image_front_small_url,image_front_url,image_url,categories_tags"
    sources = [
        (
            f"https://world.openfoodfacts.org/cgi/search.pl?search_terms={encoded_q}&search_simple=1&action=process&json=1&page_size=4&fields={fields}",
            "Open Food Facts",
            "",
        ),
        (
            f"https://world.openbeautyfacts.org/cgi/search.pl?search_terms={encoded_q}&search_simple=1&action=process&json=1&page_size=4&fields={fields}",
            "Open Beauty Facts",
            "soap shampoo cosmetic beauty personal care lip balm",
        ),
        (
            f"https://world.openproductsfacts.org/cgi/search.pl?search_terms={encoded_q}&search_simple=1&action=process&json=1&page_size=4&fields={fields}",
            "Open Products Facts",
            "household cleaner detergent",
        ),
    ]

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


def _append_upcitemdb_search(matches: list[dict], seen_imgs: set[str], search_term: str):
    if len(matches) >= 6:
        return
    encoded_q = quote(search_term, safe="")
    data = _fetch_json(f"https://api.upcitemdb.com/prod/trial/search?s={encoded_q}&match_mode=0&type=product")
    items = (data or {}).get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return
    for item in items:
        if len(matches) >= 6:
            break
        if not isinstance(item, dict):
            continue
        imgs = item.get("images") or []
        img = _safe_https_image(imgs[0]) if isinstance(imgs, list) and imgs else ""
        if not img or img in seen_imgs:
            continue
        raw_name = _clean_display_case(item.get("title") or "")
        brand = str(item.get("brand") or "").strip()
        if not raw_name and not brand:
            continue
        display_name = raw_name or brand
        if brand and raw_name and brand.lower() not in raw_name.lower():
            display_name = f"{brand} {raw_name}"
        category, emoji = _map_category_and_emoji(f"{item.get('category') or ''} {display_name}")
        seen_imgs.add(img)
        matches.append(
            {
                "code": str(item.get("ean") or item.get("upc") or ""),
                "name_en": display_name[:120],
                "brand": brand[:60],
                "quantity": str(item.get("size") or "")[:32],
                "category": category,
                "emoji": emoji,
                "image_url": img,
                "source": "UPCitemdb",
            }
        )


def _append_wikipedia_images(matches: list[dict], seen_imgs: set[str], search_term: str):
    if len(matches) >= 6:
        return
    encoded_q = quote(search_term, safe="")
    url = (
        "https://en.wikipedia.org/w/api.php"
        f"?action=query&generator=search&gsrsearch={encoded_q}&gsrlimit=5"
        "&prop=pageimages&pithumbsize=300&format=json"
    )
    data = _fetch_json(url)
    pages = ((data or {}).get("query") or {}).get("pages")
    if not isinstance(pages, dict):
        return
    for page in sorted(pages.values(), key=lambda p: p.get("index", 999)):
        if len(matches) >= 6:
            break
        thumb = (page.get("thumbnail") or {}).get("source")
        img = _safe_https_image(thumb or "")
        if not img or img in seen_imgs:
            continue
        title = _clean_display_case(page.get("title") or search_term)
        category, emoji = _map_category_and_emoji(f"{search_term} {title}")
        seen_imgs.add(img)
        matches.append(
            {
                "code": "",
                "name_en": title[:120],
                "brand": "",
                "quantity": "",
                "category": category,
                "emoji": emoji,
                "image_url": img,
                "source": "Wiki Product Image",
            }
        )


def _noun_fallback_terms(clean_q: str) -> list[str]:
    """Generate helpful generic fallback terms for Indian brands (e.g. 'Goldex ballpen' -> 'ballpoint pen')."""
    words = [w for w in re.split(r"\s+", clean_q.strip()) if len(w) >= 3]
    out: list[str] = []
    low = clean_q.lower()
    if re.search(r"\b(ballpen|ball\s*pen|gel\s*pen|pen)\b", low):
        out.append("ballpoint pen")
    elif re.search(r"\b(lip\s*bam|lip\s*balm|lip\s*guard)\b", low):
        out.append("lip balm")
    elif re.search(r"\b(agarbatti|incense|dhoop)\b", low):
        out.append("incense sticks")
    elif re.search(r"\b(sabu|sabun|soap)\b", low):
        out.append("bath soap")
    if len(words) >= 2 and words[-1].lower() not in [x.lower() for x in out]:
        out.append(words[-1])
    return out[:2]


def search_external_products_by_name(query: str) -> list[dict]:
    """
    Universal photo-by-name search across:
      1. Open Food / Beauty / Products Facts
      2. UPCitemdb Retail Search API
      3. Wikipedia/Wikimedia Image Search
      4. Generic noun fallback (so local brand + item like 'Goldex ballpen' still finds pen photos!)
    """
    clean_q = re.sub(r"\s+", " ", str(query or "").strip())
    if len(clean_q) < 2 or len(clean_q) > 80:
        return []

    cache_key = clean_q.lower()
    now = time.monotonic()
    with _search_cache_lock:
        cached = _search_cache.get(cache_key)
        if cached and (now - cached[0]) < SEARCH_CACHE_TTL_SEC:
            return cached[1]

    matches: list[dict] = []
    seen_imgs: set[str] = set()

    _append_open_facts_search(matches, seen_imgs, clean_q)
    if len(matches) < 4:
        _append_upcitemdb_search(matches, seen_imgs, clean_q)
    if len(matches) < 3:
        _append_wikipedia_images(matches, seen_imgs, clean_q)

    if len(matches) < 2:
        for fallback_term in _noun_fallback_terms(clean_q):
            _append_upcitemdb_search(matches, seen_imgs, fallback_term)
            if len(matches) < 4:
                _append_wikipedia_images(matches, seen_imgs, fallback_term)

    with _search_cache_lock:
        if len(_search_cache) > 500:
            stale = [k for k, (ts, _) in _search_cache.items() if (now - ts) >= SEARCH_CACHE_TTL_SEC]
            for k in stale[:200]:
                del _search_cache[k]
        _search_cache[cache_key] = (now, matches)

    return matches
