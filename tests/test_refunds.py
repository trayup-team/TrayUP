# Pytest automated test suite for test refunds.
from tests.session_helpers import issue_test_session

import pytest

from app.extensions import db
from app.models.order import PaymentStatus
from app.models.payment import Payment, PaymentRecordStatus
from app.models.refund import Refund, RefundStatus
from app.models.user import User, UserRole
from app.services.errors import OrderError
from app.services.order_service import create_order
from app.services.refund_service import mark_refund_processed, request_refund
from tests.payment_helpers import confirm_order_payment


def make_user(email, role, name="Test User"):
    user = User(name=name, email=email, role=role, is_active=True)
    user.set_password("StrongPass123!")
    db.session.add(user)
    db.session.commit()
    return user


def login_as(test_client, user):
    with test_client.session_transaction() as sess:
        sess["_user_id"] = str(user.id)
        sess["_fresh"] = True
        sess["sid"] = issue_test_session(user)
    return test_client


def create_paid_payment(student, menu, key="samosa"):
    order, _ = create_order(student.id, [{"menu_item_id": menu[key].id, "quantity": 2}])
    payment, _ = confirm_order_payment(order)
    return payment


@pytest.fixture
def admin(app):
    return make_user("admin@test.com", UserRole.ADMIN, name="Admin")


@pytest.fixture
def admin_client(app, admin):
    return login_as(app.test_client(), admin)


def test_full_manual_refund_is_processed_with_transfer_reference(app, admin, student, menu):
    payment = create_paid_payment(student, menu)
    refund, updated_payment, order = request_refund(payment.id, admin.id, None, "Customer asked")

    assert refund.amount_paise == payment.amount_paise
    assert refund.status == RefundStatus.PENDING
    assert updated_payment.status == PaymentRecordStatus.REFUND_REQUIRED
    assert order.payment_status == PaymentStatus.PAID

    processed, updated_payment, order = mark_refund_processed(
        refund.id,
        admin.id,
        "upi-transfer-123",
    )
    assert processed.status == RefundStatus.PROCESSED
    assert processed.external_reference == "upi-transfer-123"
    assert processed.processed_by == admin.id
    assert updated_payment.status == PaymentRecordStatus.REFUNDED
    assert order.payment_status == PaymentStatus.REFUNDED


def test_partial_refund_is_pending_until_manually_processed(app, admin, student, menu):
    payment = create_paid_payment(student, menu)
    refund, updated_payment, order = request_refund(payment.id, admin.id, 500, "Partial")

    assert refund.amount_paise == 500
    assert refund.status == RefundStatus.PENDING
    assert updated_payment.status == PaymentRecordStatus.REFUND_REQUIRED
    assert order.payment_status == PaymentStatus.PAID

    mark_refund_processed(refund.id, admin.id, "upi-transfer-456")
    assert Refund.query.filter_by(id=refund.id).one().status == RefundStatus.PROCESSED
    assert Payment.query.filter_by(id=payment.id).one().status == PaymentRecordStatus.PARTIALLY_REFUNDED


def test_pending_refund_reserves_amount_against_additional_requests(app, admin, student, menu):
    payment = create_paid_payment(student, menu)
    request_refund(payment.id, admin.id, payment.amount_paise - 100, "First")

    with pytest.raises(OrderError) as exc:
        request_refund(payment.id, admin.id, 200, "Too much")

    assert exc.value.code == "REFUND_TOO_LARGE"


def test_processed_refund_cannot_be_processed_twice(app, admin, student, menu):
    payment = create_paid_payment(student, menu)
    refund, _, _ = request_refund(payment.id, admin.id, 500, "Partial")
    mark_refund_processed(refund.id, admin.id, "upi-transfer-789")

    with pytest.raises(OrderError) as exc:
        mark_refund_processed(refund.id, admin.id, "upi-transfer-789")

    assert exc.value.code == "REFUND_NOT_PENDING"


def test_transfer_reference_cannot_be_reused(app, admin, student, menu):
    payment = create_paid_payment(student, menu)
    first, _, _ = request_refund(payment.id, admin.id, 500, "First")
    second, _, _ = request_refund(payment.id, admin.id, 500, "Second")
    mark_refund_processed(first.id, admin.id, "same-transfer-reference")

    with pytest.raises(OrderError) as exc:
        mark_refund_processed(second.id, admin.id, "same-transfer-reference")

    assert exc.value.code == "REFUND_REFERENCE_ALREADY_USED"
    assert Refund.query.filter_by(id=second.id).one().status == RefundStatus.PENDING


def test_manual_refund_requires_transfer_reference(app, admin, student, menu):
    payment = create_paid_payment(student, menu)
    refund, _, _ = request_refund(payment.id, admin.id, 500, "Partial")

    with pytest.raises(OrderError) as exc:
        mark_refund_processed(refund.id, admin.id, " ")

    assert exc.value.code == "INVALID_REFUND_REFERENCE"
    assert Refund.query.filter_by(id=refund.id).one().status == RefundStatus.PENDING


def test_student_cannot_request_refund(student_client, student, menu):
    payment = create_paid_payment(student, menu)
    response = student_client.post(
        f"/api/admin/payments/{payment.id}/refund",
        json={"amount_paise": 100, "reason": "Try"},
    )
    assert response.status_code == 403


def test_refund_requires_reason(admin_client, student, menu):
    payment = create_paid_payment(student, menu)
    response = admin_client.post(f"/api/admin/payments/{payment.id}/refund", json={"amount_paise": 100})
    assert response.status_code == 400


def test_student_cannot_view_refunds(student_client, student, menu):
    payment = create_paid_payment(student, menu)
    response = student_client.get(f"/api/admin/payments/{payment.id}/refunds")
    assert response.status_code == 403


def test_unauthenticated_cannot_request_refund(anon_client, student, menu):
    payment = create_paid_payment(student, menu)
    response = anon_client.post(f"/api/admin/payments/{payment.id}/refund", json={"reason": "No"})
    assert response.status_code == 401
