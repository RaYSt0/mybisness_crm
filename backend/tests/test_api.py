from fastapi.testclient import TestClient

from app.main import app


def create_organization(client: TestClient, *, suffix: str = "one") -> dict:
    response = client.post(
        "/api/v1/organizations",
        json={
            "name": f"Студия {suffix}",
            "owner_name": "Игнорируется: имя берётся из аккаунта",
            "owner_email": f"owner.{suffix}@example.com",
            "business_type": "dance",
            "enabled_modules": ["subscriptions", "scheduling"],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_health(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/api/v1/health").json() == {"status": "ok"}


def test_authentication_refresh_rotation_logout_and_protected_access(client: TestClient) -> None:
    profile = client.get("/api/v1/auth/me")
    assert profile.status_code == 200
    assert profile.json()["email"] == "owner@example.com"

    original_cookie = client.cookies.get("flowbiz_refresh")
    assert original_cookie
    refreshed = client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200
    rotated_cookie = client.cookies.get("flowbiz_refresh")
    assert rotated_cookie and rotated_cookie != original_cookie

    client.cookies.set("flowbiz_refresh", original_cookie, path="/api/v1/auth")
    replay = client.post("/api/v1/auth/refresh")
    assert replay.status_code == 401

    client.cookies.set("flowbiz_refresh", rotated_cookie, path="/api/v1/auth")
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.post("/api/v1/auth/refresh").status_code == 401

    client.headers.pop("Authorization", None)
    assert client.get("/api/v1/auth/me").status_code == 401


def test_registration_login_and_validation(client: TestClient) -> None:
    bad = client.post(
        "/api/v1/auth/register",
        json={"full_name": " ", "email": "bad", "password": "short"},
    )
    assert bad.status_code == 422

    duplicate = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Дубликат", "email": "OWNER@example.com", "password": "secure-lab-password"},
    )
    assert duplicate.status_code == 409

    client.headers.pop("Authorization", None)
    wrong_password = client.post(
        "/api/v1/auth/login",
        json={"email": "owner@example.com", "password": "incorrect-password"},
    )
    assert wrong_password.status_code == 401
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "OWNER@example.com", "password": "secure-lab-password"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["email"] == "owner@example.com"
    client.headers["Authorization"] = f"Bearer {login.json()['access_token']}"


def test_organization_crud_and_one_owner_can_have_multiple_workspaces(client: TestClient) -> None:
    organization = create_organization(client)
    organization_id = organization["id"]

    assert organization["name"] == "Студия one"
    assert organization["owner_email"] == "owner@example.com"
    assert "students" not in organization

    listed = client.get("/api/v1/organizations?skip=0&limit=10")
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["id"] == organization_id

    updated = client.patch(
        f"/api/v1/organizations/{organization_id}",
        json={"name": "Студия Ритм", "enabled_modules": ["finance"]},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Студия Ритм"
    assert updated.json()["enabled_modules"] == ["finance"]

    second = create_organization(client, suffix="two")
    assert second["id"] != organization_id
    assert client.get("/api/v1/organizations").json()["total"] == 2

    assert client.delete(f"/api/v1/organizations/{organization_id}").status_code == 204
    assert client.get(f"/api/v1/organizations/{organization_id}").status_code == 404


def test_validation_missing_resources_and_unauthenticated_access(client: TestClient) -> None:
    openapi_paths = client.get("/openapi.json").json()["paths"]
    assert not any("students" in path for path in openapi_paths)

    bad_organization = client.post(
        "/api/v1/organizations",
        json={
            "name": " ",
            "owner_name": "Анна",
            "owner_email": "not-an-email",
            "business_type": "unknown",
        },
    )
    assert bad_organization.status_code == 422
    assert bad_organization.json()["detail"]

    organization = create_organization(client)
    assert client.get(f"/api/v1/organizations/{organization['id']}/students").status_code == 404

    missing_organization = client.get("/api/v1/organizations/9999")
    assert missing_organization.status_code == 404
    assert missing_organization.json()["detail"] == "Организация не найдена"

    no_patch_fields = client.patch(f"/api/v1/organizations/{organization['id']}", json={})
    assert no_patch_fields.status_code == 422

    client.headers.pop("Authorization", None)
    assert client.get("/api/v1/organizations").status_code == 401


def test_lab3_workspace_configuration_is_stored_and_versioned(client: TestClient) -> None:
    organization = create_organization(client)
    url = f"/api/v1/organizations/{organization['id']}/workspace"
    configuration = {
        "category": "sport",
        "description": "Детская спортивная секция",
        "entities": [{"id": "clients", "plural": "Клиенты", "enabled": True}],
        "processes": [],
        "automations": [],
    }

    first = client.put(url, json={"configuration": configuration})
    assert first.status_code == 200, first.text
    assert first.json()["version"] == 1
    assert first.json()["configuration"] == configuration

    changed = {**configuration, "description": "Обновлённое описание"}
    second = client.put(url, json={"configuration": changed})
    assert second.status_code == 200
    assert second.json()["version"] == 2
    assert client.get(url).json()["configuration"] == changed

    invalid = client.put(url, json={"configuration": {"entities": "not-a-list"}})
    assert invalid.status_code == 422
    assert client.get("/api/v1/organizations/9999/workspace").status_code == 404


def test_lab5_client_crud_search_summary_persistence_and_tenant_isolation(client: TestClient) -> None:
    first = create_organization(client, suffix="clients-one")
    second = create_organization(client, suffix="clients-two")
    first_url = f"/api/v1/organizations/{first['id']}/clients"
    second_url = f"/api/v1/organizations/{second['id']}/clients"

    created = client.post(first_url, json={
        "name": "  Анна Смирнова  ",
        "contact": "+7 900 111-22-33",
        "email": "anna@example.com",
        "status": "new",
        "segment": "Группа А",
    })
    assert created.status_code == 201, created.text
    assert created.json()["name"] == "Анна Смирнова"
    client.post(first_url, json={"name": "Иван Петров", "status": "attention"})
    other = client.post(second_url, json={"name": "Свой клиент"}).json()

    searched = client.get(f"{first_url}?search=Анна")
    assert searched.json()["total"] == 1
    assert searched.json()["items"][0]["id"] == created.json()["id"]
    assert client.get(f"{first_url}/{other['id']}").status_code == 404

    updated = client.patch(
        f"{first_url}/{created.json()['id']}",
        json={"status": "active", "segment": "Постоянный клиент"},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "active"
    assert updated.json()["segment"] == "Постоянный клиент"
    assert client.get(f"{first_url}/{created.json()['id']}").json()["name"] == "Анна Смирнова"

    summary = client.get(f"/api/v1/organizations/{first['id']}/dashboard-summary")
    assert summary.json() == {
        "total_clients": 2,
        "active_clients": 1,
        "new_clients": 0,
        "attention_clients": 1,
    }
    assert client.get(f"/api/v1/organizations/{second['id']}/dashboard-summary").json()["total_clients"] == 1

    deleted = client.delete(f"{first_url}/{created.json()['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/organizations/{first['id']}/dashboard-summary").json()["total_clients"] == 1
    assert client.get(f"{first_url}/{created.json()['id']}").status_code == 404

    with TestClient(app) as another_user:
        registration = another_user.post(
            "/api/v1/auth/register",
            json={"full_name": "Другой владелец", "email": "other@example.com", "password": "another-secure-password"},
        )
        assert registration.status_code == 201
        another_user.headers["Authorization"] = f"Bearer {registration.json()['access_token']}"
        assert another_user.get("/api/v1/organizations").json()["total"] == 0
        assert another_user.get(f"/api/v1/organizations/{second['id']}").status_code == 404
        assert another_user.get(second_url).status_code == 404
