"""Unit & integration tests for role-specific SHG invite codes and keypad-phone members."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db.database import UnnatiDatabase, get_db
from app.main import create_app
from app.mocks.seed_data import GROUP_1_ID, GROUP_2_ID


def _make_client() -> tuple[TestClient, UnnatiDatabase]:
    db = UnnatiDatabase(db_path=":memory:")
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app), db


def test_get_seeded_group_invites_and_create_new_group_invites() -> None:
    client, _ = _make_client()

    res = client.get(
        f"/api/groups/{GROUP_1_ID}/invites",
        headers={"X-Demo-Role": "leader"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["groupId"] == GROUP_1_ID
    assert body["inviteCodes"]["quality_checker"] == "UNNATI-QC-482"
    assert body["inviteCodes"]["member"] == "UNNATI-MEM-482"
    assert len(body["codes"]) == 2
    assert len(body["members"]) >= 4

    created = client.post(
        "/api/groups/create",
        headers={"X-Demo-Role": "leader"},
        json={"name": "Sakhi Mahila Bachat Gat", "primaryLanguage": "mr"},
    )
    assert created.status_code == 201
    cbody = created.json()
    assert cbody["inviteCodes"]["quality_checker"].startswith("UNNATI-QC-")
    assert cbody["inviteCodes"]["member"].startswith("UNNATI-MEM-")
    assert cbody["inviteCodes"]["quality_checker"] != "UNNATI-QC-482"


def test_join_invite_for_quality_checker_and_member() -> None:
    client, _ = _make_client()

    # Case-insensitive & whitespace-trimmed quality checker invite
    qc_res = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": "  unnati-qc-482 ",
            "member_name": "Sunita Patil",
            "phone": "9876543210",
            "preferred_language": "mr",
        },
    )
    assert qc_res.status_code == 200
    qc_body = qc_res.json()
    assert qc_body["group_id"] == GROUP_1_ID
    assert qc_body["role"] == "quality_checker"
    assert qc_body["canonical_role"] == "checker"
    assert qc_body["member_name"] == "Sunita Patil"
    assert qc_body["preferred_language"] == "mr"
    assert qc_body["phone"] == "9876543210"
    assert qc_body["accessToken"]

    # Member invite
    mem_res = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": "UNNATI-MEM-482",
            "member_name": "Kavita Shinde",
            "phone": "+91 9823011223",
            "preferred_language": "hi",
        },
    )
    assert mem_res.status_code == 200
    mem_body = mem_res.json()
    assert mem_body["group_id"] == GROUP_1_ID
    assert mem_body["role"] == "member"
    assert mem_body["canonical_role"] == "member"
    assert mem_body["preferred_language"] == "hi"
    assert mem_body["phone"] == "9823011223"

    # Both newly joined accounts appear in Leader's group roster
    invites_res = client.get(
        f"/api/groups/{GROUP_1_ID}/invites",
        headers={"X-Demo-Role": "leader"},
    )
    assert invites_res.status_code == 200
    member_names = {m["name"] for m in invites_res.json()["members"]}
    assert "Sunita Patil" in member_names
    assert "Kavita Shinde" in member_names


def test_join_invite_rejects_invalid_or_empty_code_and_bad_phone() -> None:
    client, _ = _make_client()

    bad_code = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": "INVALID-CODE-999",
            "member_name": "Meera",
            "phone": "9876543210",
            "preferred_language": "en",
        },
    )
    assert bad_code.status_code == 400

    empty_code = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": "   ",
            "member_name": "Meera",
            "phone": "9876543210",
            "preferred_language": "en",
        },
    )
    assert empty_code.status_code == 400

    bad_phone = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": "UNNATI-MEM-482",
            "member_name": "Meera",
            "phone": "12345",
            "preferred_language": "en",
        },
    )
    assert bad_phone.status_code == 400


def test_keypad_member_registration_and_permissions() -> None:
    client, _ = _make_client()

    # Non-leader cannot register keypad member or read invites
    forbidden_invites = client.get(
        f"/api/groups/{GROUP_1_ID}/invites",
        headers={"X-Demo-Role": "member"},
    )
    assert forbidden_invites.status_code == 403

    forbidden_kp = client.post(
        f"/api/groups/{GROUP_1_ID}/keypad-members",
        headers={"X-Demo-Role": "checker"},
        json={"member_name": "Lata Bai", "phone": "9811122233", "preferred_language": "mr"},
    )
    assert forbidden_kp.status_code == 403

    # Cross-group blocked
    cross_kp = client.post(
        f"/api/groups/{GROUP_2_ID}/keypad-members",
        headers={"X-Demo-Role": "leader"},
        json={"member_name": "Lata Bai", "phone": "9811122233", "preferred_language": "mr"},
    )
    assert cross_kp.status_code == 403

    # Leader registers keypad-phone member
    kp_res = client.post(
        f"/api/groups/{GROUP_1_ID}/keypad-members",
        headers={"X-Demo-Role": "leader"},
        json={"member_name": "Lata Tai (Keypad)", "phone": "9811122233", "preferred_language": "mr"},
    )
    assert kp_res.status_code == 201
    kp_body = kp_res.json()
    assert kp_body["groupId"] == GROUP_1_ID
    assert kp_body["memberName"] == "Lata Tai (Keypad)"
    assert kp_body["phone"] == "9811122233"
    assert kp_body["preferredLanguage"] == "mr"

    # Listed in group invites response
    roster = client.get(
        f"/api/groups/{GROUP_1_ID}/invites",
        headers={"X-Demo-Role": "leader"},
    ).json()
    assert len(roster["keypadMembers"]) == 1
    assert roster["keypadMembers"][0]["memberName"] == "Lata Tai (Keypad)"

    # Demo reset restores clean invite state without foreign key errors
    reset_res = client.post("/api/demo/reset", headers={"X-Demo-Role": "leader"})
    assert reset_res.status_code == 200
