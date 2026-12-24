from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from ..auth import require_owner_auth
from ..cache import invalidate_data_caches
from ..database import get_db
from ..models import AuthSession, Expense
from ..schemas import ExpenseCreate, ExpenseOut

router = APIRouter(prefix="/api/expenses", tags=["Shop Expenses"])


@router.get("", response_model=list[ExpenseOut])
def list_expenses(include_deleted: bool = Query(default=False), db: Session = Depends(get_db)):
    q = db.query(Expense)
    if not include_deleted:
        q = q.filter(Expense.deleted_at.is_(None))
    return q.order_by(Expense.created_at.desc()).limit(100).all()


@router.post("", response_model=ExpenseOut)
def create_expense(payload: ExpenseCreate, db: Session = Depends(get_db)):
    exp = Expense(
        title=payload.title.strip(),
        category=payload.category.strip() or "Other",
        amount=Decimal(str(payload.amount)),
        note=payload.note.strip() if payload.note else None,
    )
    db.add(exp)
    db.commit()
    invalidate_data_caches()
    db.refresh(exp)
    return exp


@router.delete("/{expense_id}")
def delete_expense(
    expense_id: int,
    db: Session = Depends(get_db),
    sess: AuthSession = Depends(require_owner_auth),
):
    exp = db.query(Expense).filter(Expense.id == expense_id, Expense.deleted_at.is_(None)).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Expense not found")
    exp.deleted_at = datetime.now(timezone.utc).replace(tzinfo=None)
    exp.deleted_by = sess.username
    db.commit()
    invalidate_data_caches()
    return {"deleted": True, "soft_deleted": True, "id": expense_id, "deleted_by": exp.deleted_by}
