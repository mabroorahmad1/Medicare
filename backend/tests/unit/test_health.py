import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from app.api.v1.schemas import ProviderCreate, ServiceCreate, StaffUpdate
from app.core.config import Settings
from app.main import app


def test_vercel_env_cors_origins_and_empty_vars(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "https://medicare.example.com/")
    monkeypatch.setenv("JWT_EXPIRE_MINUTES", "")
    monkeypatch.setenv("MONGO_DB", "")
    monkeypatch.setenv("COOKIE_SAMESITE", "None")
    monkeypatch.setenv("COOKIE_SECURE", "")
    monkeypatch.setenv("ADMIN_EMAIL", "")
    monkeypatch.setenv("MONGODB_URI", "mongodb+srv://user:pass@cluster.mongodb.net/?retryWrites=true")

    loaded = Settings(_env_file=None)
    assert "https://medicare.example.com" in loaded.cors_origins
    assert loaded.jwt_expire_minutes == 30
    assert loaded.mongo_db == "appointment_booking"
    assert loaded.cookie_samesite == "none"
    assert loaded.cookie_secure is None
    assert loaded.admin_email is None
    assert loaded.mongo_uri.get_secret_value() == "mongodb+srv://user:pass@cluster.mongodb.net/?retryWrites=true"


@pytest.mark.asyncio
async def test_cors_preflight_for_configured_origin() -> None:
    origin = "http://localhost:5173"
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for method, path in [
            ("POST", "/api/v1/auth/login"),
            ("PUT", "/api/v1/admin/availability/rules"),
            ("PATCH", "/api/v1/admin/appointments/123/status"),
        ]:
            preflight = await client.options(
                path,
                headers={
                    "Origin": origin,
                    "Access-Control-Request-Method": method,
                    "Access-Control-Request-Headers": "content-type,authorization,x-csrf-token",
                },
            )
            assert preflight.status_code == 200
            assert preflight.headers.get("access-control-allow-origin") == origin
            assert preflight.headers.get("access-control-allow-credentials") == "true"



@pytest.mark.asyncio
async def test_health_check() -> None:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert data["service"] == "medicare-api"


@pytest.mark.asyncio
async def test_ready_check() -> None:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/ready")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ready"


@pytest.mark.asyncio
async def test_unauthenticated_admin_routes_blocked() -> None:
    app.state.db = {}
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for path in [
            "/api/v1/auth/me",
            "/api/v1/admin/staff",
            "/api/v1/admin/services",
            "/api/v1/admin/providers",
            "/api/v1/admin/appointments",
            "/api/v1/appointments",
        ]:
            res = await client.get(path)
            assert res.status_code == 401
            forged_res = await client.get(path, headers={"Authorization": "Bearer forged.jwt.token"})
            assert forged_res.status_code == 401


def test_schema_nosql_and_xss_sanitization() -> None:
    with pytest.raises(ValidationError):
        StaffUpdate(full_name="<script>alert(1)</script>")

    with pytest.raises(ValidationError):
        ServiceCreate(name="$ne: admin", duration_minutes=30, price_cents=5000)

    with pytest.raises(ValidationError):
        ProviderCreate(display_name="Dr. {inject}", email="doc@example.com")

