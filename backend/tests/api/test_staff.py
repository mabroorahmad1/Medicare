import os

import pytest
from httpx import AsyncClient


def _env_or_skip(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        pytest.skip(f"Set {name} to run live staff API integration test")
    return value


@pytest.mark.asyncio
async def test_staff_and_role_management() -> None:
    base_url = os.environ.get("TEST_API_BASE_URL", "http://127.0.0.1:8000")
    admin_password = _env_or_skip("SEED_ADMIN_PASSWORD")
    staff_password = _env_or_skip("SEED_STAFF_PASSWORD")
    patient_password = _env_or_skip("SEED_PATIENT_PASSWORD")
    temp_staff_password = _env_or_skip("TEST_TEMP_STAFF_PASSWORD")

    async with AsyncClient(base_url=base_url, timeout=15.0) as client:
        admin_login = await client.post(
            "/api/v1/auth/login",
            json={"email": "admin@example.test", "password": admin_password},
        )
        assert admin_login.status_code == 200
        admin_csrf = admin_login.cookies.get("csrf_token")
        admin_headers = {"X-CSRF-Token": admin_csrf} if admin_csrf else {}

        staff_list_res = await client.get("/api/v1/admin/staff")
        assert staff_list_res.status_code == 200
        staff_list = staff_list_res.json()
        assert any(u["email"] == "staff@example.test" for u in staff_list)

        new_staff_email = "nurse_test@example.test"
        for u in staff_list:
            if u["email"] == new_staff_email:
                await client.delete(f"/api/v1/admin/staff/{u['id']}", headers=admin_headers)

        create_res = await client.post(
            "/api/v1/admin/staff",
            json={
                "email": new_staff_email,
                "full_name": "Nurse Jackie",
                "password": temp_staff_password,
                "role": "staff",
                "is_active": True,
            },
            headers=admin_headers,
        )
        assert create_res.status_code == 201
        created_staff = create_res.json()
        assert created_staff["role"] == "staff"
        assert created_staff["email"] == new_staff_email

        patch_res = await client.patch(
            f"/api/v1/admin/staff/{created_staff['id']}",
            json={"full_name": "Nurse Jackie RN"},
            headers=admin_headers,
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["full_name"] == "Nurse Jackie RN"

        async with AsyncClient(base_url=base_url, timeout=15.0) as staff_client:
            staff_login = await staff_client.post(
                "/api/v1/auth/login",
                json={"email": "staff@example.test", "password": staff_password},
            )
            assert staff_login.status_code == 200
            assert staff_login.json()["role"] == "staff"

            staff_appts = await staff_client.get("/api/v1/admin/appointments")
            assert staff_appts.status_code == 200

            staff_csrf = staff_login.cookies.get("csrf_token")
            staff_headers = {"X-CSRF-Token": staff_csrf} if staff_csrf else {}
            staff_attempt = await staff_client.post(
                "/api/v1/admin/staff",
                json={
                    "email": "unauthorized@example.test",
                    "full_name": "Unauthorized User",
                    "password": temp_staff_password,
                },
                headers=staff_headers,
            )
            assert staff_attempt.status_code == 403

        async with AsyncClient(base_url=base_url, timeout=15.0) as patient_client:
            patient_login = await patient_client.post(
                "/api/v1/auth/login",
                json={"email": "patient@example.test", "password": patient_password},
            )
            assert patient_login.status_code == 200
            assert patient_login.json()["role"] == "patient"

            patient_blocked = await patient_client.get("/api/v1/admin/appointments")
            assert patient_blocked.status_code == 403

        delete_res = await client.delete(
            f"/api/v1/admin/staff/{created_staff['id']}",
            headers=admin_headers,
        )
        assert delete_res.status_code == 204
