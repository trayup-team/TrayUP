# Pytest automated test suite for test upi account reference.
def test_initiate_upi_returns_the_upi_id_the_order_is_paid_to(app, student, menu, client):
    # The storefront compares this ID with the static account QR before showing that QR, so the
    # response must always name the UPI ID the order will be reconciled against.
    from tests.test_universal_payments import make_order

    order = make_order(student, menu)
    response = client.post("/api/payments/upi/initiate", json={"order_id": order.id})
    assert response.status_code == 200
    data = response.get_json()["data"]

    assert isinstance(data["upi_vpa"], str)
    assert "@" in data["upi_vpa"]
