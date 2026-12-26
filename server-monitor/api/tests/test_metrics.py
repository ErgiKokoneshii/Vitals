from fastapi.testclient import TestClient

from app.main import app
from app.services import metrics_service

client = TestClient(app)


def test_host_returns_rows(monkeypatch):
    fake = [{"id": "abc", "cpu_percent": 5.0}]
    monkeypatch.setattr(metrics_service, "latest_host", lambda limit: fake)

    response = client.get("/metrics/host")

    assert response.status_code == 200
    assert response.json() == fake


def test_limit_too_big_is_rejected():
    response = client.get("/metrics/host?limit=999")
    assert response.status_code == 422


def test_unknown_id_is_404(monkeypatch):
    monkeypatch.setattr(metrics_service, "find_by_id", lambda metric_id: None)

    response = client.get("/metrics/nothing")

    assert response.status_code == 404