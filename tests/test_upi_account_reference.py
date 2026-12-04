from urllib.parse import parse_qs, urlsplit


def test_initiate_upi_returns_the_upi_id_the_order_is_paid_to(app, student, menu, client):
    from tests.test_universal_payments import make_order

    order = make_order(student, menu)
    response = client.post("/api/payments/upi/initiate", json={"order_id": order.id})
    assert response.status_code == 200
    data = response.get_json()["data"]

    assert isinstance(data["upi_vpa"], str)
    assert "@" in data["upi_vpa"]
    assert data["amount_locked"] is True
    assert data["qr_svg_url"] == f"/api/payments/{order.id}/upi-qr.svg"

    params = parse_qs(urlsplit(data["upi_uri"]).query)
    assert params["pa"] == [data["upi_vpa"]]
    assert params["am"] == [f"{order.total_paise / 100:.2f}"]
    assert params["cu"] == ["INR"]
    assert "mam" not in params
