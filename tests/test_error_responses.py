# Pytest automated test suite for test error responses.
def test_unhandled_api_error_returns_json_with_message(app):
    # Let Flask turn the exception into its 500 response instead of re-raising it in the test.
    app.config["PROPAGATE_EXCEPTIONS"] = False

    @app.get("/api/_test_unhandled_error")
    def unhandled_error():
        raise RuntimeError("simulated crash")

    response = app.test_client().get("/api/_test_unhandled_error")

    assert response.status_code == 500
    assert response.is_json
    body = response.get_json()
    assert body["success"] is False
    assert body["error"]["code"] == "INTERNAL_ERROR"
    assert "simulated crash" not in body["message"]
