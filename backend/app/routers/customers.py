from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from ..cache import get_cached_shop_dict, invalidate_data_caches
from ..database import get_db
from ..models import Customer, ShopProfile, UdharTransaction
from ..schemas import CustomerCreate, CustomerOut, UdharPaymentRequest
from ..security import lock_query
from ..seed import make_avatar_svg

router = APIRouter(prefix="/api/customers", tags=["Customers & Udhar"])


def _phone_digits_tail(phone: str) -> str:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    return digits[-10:] if len(digits) >= 10 else digits


def _find_customer_by_phone(db: Session, phone: str) -> Customer | None:
    clean_phone = str(phone or "").strip()
    if not clean_phone:
        return None
    exact = db.query(Customer).filter(Customer.phone == clean_phone).first()
    if exact:
        return exact
    tail = _phone_digits_tail(clean_phone)
    if len(tail) >= 8:
        for c in db.query(Customer).filter(Customer.phone.contains(tail)).all():
            if _phone_digits_tail(c.phone) == tail:
                return c
    return None


def get_or_create_customer(
    db: Session,
    *,
    name: str,
    phone: str,
    avatar_bg: str = "#E3ECEF",
    avatar_ring: str = "#315762",
    avatar_shirt: str = "#E9631A",
    custom_avatar: str | None = None,
    initial_visit_count: int = 0,
) -> Customer:
    """Idempotent customer lookup/create resilient to concurrent same-phone transactions."""
    clean_phone = phone.strip()
    existing = _find_customer_by_phone(db, clean_phone)
    if existing:
        return existing

    cname = (name or "Customer").strip() or "Customer"
    initials = "".join([w[0].upper() for w in cname.split()[:2]]) or "CU"
    avatar = custom_avatar or make_avatar_svg(initials, avatar_bg, avatar_ring, avatar_shirt)
    cust = Customer(
        name=cname,
        phone=clean_phone,
        customer_type="new",
        avatar_url=avatar,
        udhar_balance=Decimal("0.00"),
        total_spent=Decimal("0.00"),
        visit_count=initial_visit_count,
    )
    try:
        with db.begin_nested():
            db.add(cust)
            db.flush()
        return cust
    except IntegrityError:
        concurrent = db.query(Customer).filter(Customer.phone == clean_phone).first()
        if concurrent:
            return concurrent
        raise


@router.get("", response_model=list[CustomerOut])
def list_customers(
    search: Optional[str] = Query(default=None),
    udhar_only: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    query = db.query(Customer)
    if udhar_only:
        query = query.filter(Customer.udhar_balance > 0)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter((Customer.name.ilike(term)) | (Customer.phone.ilike(term)))

    if udhar_only:
        return query.order_by(Customer.udhar_balance.desc()).all()
    return query.order_by(Customer.id.desc()).all()


@router.post("", response_model=CustomerOut)
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db)):
    clean_phone = payload.phone.strip()
    existing = db.query(Customer).filter(Customer.phone == clean_phone).first()
    if existing:
        raise HTTPException(status_code=400, detail="Customer with this mobile number already exists")

    initials = "".join([w[0].upper() for w in payload.name.strip().split()[:2]]) or "CU"
    avatar = payload.avatar_url or make_avatar_svg(initials, "#E3ECEF", "#315762", "#E9631A")

    cust = Customer(
        name=payload.name.strip(),
        phone=clean_phone,
        customer_type=payload.customer_type,
        avatar_url=avatar,
        udhar_balance=Decimal("0.00"),
        total_spent=Decimal("0.00"),
        visit_count=1,
    )
    try:
        db.add(cust)
        db.commit()
        invalidate_data_caches()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Customer with this mobile number already exists")
    db.refresh(cust)
    return cust


@router.get("/by-phone/{phone}")
def lookup_customer_by_phone(phone: str, db: Session = Depends(get_db)):
    cust = _find_customer_by_phone(db, phone)
    if not cust:
        return {"found": False, "customer": None}
    return {
        "found": True,
        "customer": {
            "id": cust.id,
            "name": cust.name,
            "phone": cust.phone,
            "customer_type": cust.customer_type,
            "udhar_balance": float(cust.udhar_balance),
        },
    }


@router.get("/{customer_id}/udhar-ledger")
def get_udhar_ledger(customer_id: int, db: Session = Depends(get_db)):
    cust = db.query(Customer).filter(Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    shop = get_cached_shop_dict(db)
    txs = (
        db.query(UdharTransaction)
        .filter(UdharTransaction.customer_id == customer_id)
        .order_by(UdharTransaction.created_at.desc())
        .all()
    )

    shop_gu = shop["shop_name_gu"] if shop else "અમારી દુકાન"
    shop_en = shop["shop_name_en"] if shop else ""
    reminder_text = (
        f"નમસ્તે {cust.name} જી 🙏,\n"
        f"{shop_gu} ({shop_en}) તરફથી નમ્ર યાદી: "
        f"તમારા ખાતામાં હાલમાં ₹{float(cust.udhar_balance):.2f} બાકી છે. "
        f"તમને અનુકૂળ સમયે ચુકવણી કરવા વિનંતી. આભાર!"
    )

    return {
        "customer": {
            "id": cust.id,
            "name": cust.name,
            "phone": cust.phone,
            "customer_type": cust.customer_type,
            "avatar_url": cust.avatar_url,
            "udhar_balance": float(cust.udhar_balance),
            "total_spent": float(cust.total_spent),
        },
        "reminder_text": reminder_text,
        "transactions": [
            {
                "id": t.id,
                "tx_type": t.tx_type,
                "amount": float(t.amount),
                "note": t.note,
                "created_at": t.created_at.isoformat(),
            }
            for t in txs
        ],
    }


@router.post("/{customer_id}/udhar-pay")
def record_udhar_payment(customer_id: int, payload: UdharPaymentRequest, db: Session = Depends(get_db)):
    cust = lock_query(db.query(Customer).filter(Customer.id == customer_id)).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    amt = Decimal(str(payload.amount))
    current = Decimal(str(cust.udhar_balance))
    if amt > current:
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount ₹{amt} exceeds pending udhar ₹{current}",
        )

    cust.udhar_balance = current - amt
    db.add(
        UdharTransaction(
            customer_id=cust.id,
            tx_type="credit",
            amount=amt,
            note=payload.note or "Udhar payment collected",
        )
    )
    db.commit()
    invalidate_data_caches()
    db.refresh(cust)

    return {
        "customer_id": cust.id,
        "new_udhar_balance": float(cust.udhar_balance),
        "paid_amount": float(amt),
    }
