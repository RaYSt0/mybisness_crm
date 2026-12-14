from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PaymentCheckout(Base):
    __tablename__ = "payment_checkouts"

    operation_id: Mapped[int] = mapped_column(ForeignKey("workspace_operations.id", ondelete="CASCADE"), primary_key=True)
    key: Mapped[str] = mapped_column(String(36), unique=True)
    provider_id: Mapped[str | None] = mapped_column(String(36), unique=True)
    redirect_url: Mapped[str | None] = mapped_column(String(2048))
    return_url: Mapped[str] = mapped_column(String(2048))
    shop_id: Mapped[str] = mapped_column(String(40))
    test_mode: Mapped[bool]
    status: Mapped[str] = mapped_column(String(32))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
