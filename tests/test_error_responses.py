from app.extensions import db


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


def test_rollback_failure_is_logged_while_returning_internal_error(app, monkeypatch, caplog):
    app.config["PROPAGATE_EXCEPTIONS"] = False

    def fail_rollback():
        raise RuntimeError("simulated rollback failure")

    monkeypatch.setattr(db.session, "rollback", fail_rollback)

    @app.get("/api/_test_rollback_failure")
    def rollback_failure():
        raise RuntimeError("simulated crash")

    response = app.test_client().get("/api/_test_rollback_failure")

    assert response.status_code == 500
    assert "Failed to roll back database session" in caplog.text


def test_api_http_error_without_description_includes_status(app):
    from werkzeug.exceptions import BadRequest

    @app.get("/api/_test_http_error_without_description")
    def http_error_without_description():
        raise BadRequest(description="")

    response = app.test_client().get("/api/_test_http_error_without_description")

    assert response.status_code == 400
    assert response.get_json()["message"] == "Bad Request (HTTP 400)."
