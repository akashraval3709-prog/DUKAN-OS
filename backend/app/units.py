from decimal import Decimal, ROUND_HALF_UP

ALLOWED_INPUT_UNITS = {
    "kg": ["kg", "gram"],
    "litre": ["litre", "ml"],
    "piece": ["piece"],
    "packet": ["packet"],
}

UNIT_LABELS = {
    "kg": "KG",
    "gram": "Gram",
    "litre": "Litre",
    "ml": "ML",
    "piece": "Piece",
    "packet": "Packet",
}


def to_decimal(value) -> Decimal:
    return Decimal(str(value))


def round_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def round_qty(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)


def convert_to_base_qty(qty: float, input_unit: str, base_unit: str) -> Decimal:
    """Convert customer-selected unit (e.g. 500 gram) into product base unit (0.500 kg)."""
    u_in = input_unit.lower().strip()
    u_base = base_unit.lower().strip()

    allowed = ALLOWED_INPUT_UNITS.get(u_base)
    if not allowed or u_in not in allowed:
        raise ValueError(f"Unit '{input_unit}' is not compatible with base unit '{base_unit}'")

    d_qty = to_decimal(qty)
    if d_qty <= 0:
        raise ValueError("Quantity must be greater than zero")

    if u_in == u_base:
        return round_qty(d_qty)
    if u_base == "kg" and u_in == "gram":
        return round_qty(d_qty / Decimal("1000"))
    if u_base == "litre" and u_in == "ml":
        return round_qty(d_qty / Decimal("1000"))

    raise ValueError(f"Unsupported conversion from '{input_unit}' to '{base_unit}'")
