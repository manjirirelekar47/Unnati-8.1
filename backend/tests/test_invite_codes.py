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
        json={
            "group_name": "Sakhi Mahila Bachat Gat",
            "leader_name": "Rekha Deshmukh",
            "phone": "9822001122",
            "preferred_language": "mr",
        },
    )
    assert created.status_code == 201
    cbody = created.json()
    assert cbody["group_name"] == "Sakhi Mahila Bachat Gat"
    assert cbody["leader_name"] == "Rekha Deshmukh"
    assert cbody["role"] == "leader"
    assert cbody["invites"]["quality_checker"].startswith("UNNATI-QC-")
    assert cbody["invites"]["member"].startswith("UNNATI-MEM-")
    assert cbody["invites"]["quality_checker"] != "UNNATI-QC-482"
    assert cbody["accessToken"]

    # Leader of newly created SHG can inspect their own invites using the returned bearer token
    new_gid = cbody["group_id"]
    own_invites = client.get(
        f"/api/groups/{new_gid}/invites",
        headers={"Authorization": f"Bearer {cbody['accessToken']}"},
    )
    assert own_invites.status_code == 200
    assert own_invites.json()["groupName"] == "Sakhi Mahila Bachat Gat"


def test_rotate_group_invites_and_reject_old_codes() -> None:
    client, _ = _make_client()

    created = client.post(
        "/api/groups/create",
        json={
            "group_name": "Tejaswini Bachat Gat",
            "leader_name": "Anjali Kale",
            "phone": "9823099887",
            "preferred_language": "hi",
        },
    ).json()
    gid = created["group_id"]
    token = created["accessToken"]
    old_qc = created["invites"]["quality_checker"]
    old_mem = created["invites"]["member"]

    # Non-leader cannot rotate codes
    forbidden_rotate = client.post(
        f"/api/groups/{GROUP_1_ID}/invites/rotate",
        headers={"X-Demo-Role": "member"},
    )
    assert forbidden_rotate.status_code == 403

    # Cross-group leader cannot rotate another group's codes
    cross_rotate = client.post(
        f"/api/groups/{GROUP_2_ID}/invites/rotate",
        headers={"X-Demo-Role": "leader"},
    )
    assert cross_rotate.status_code == 403

    # Leader rotates codes for their own SHG
    rotated = client.post(
        f"/api/groups/{gid}/invites/rotate",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert rotated.status_code == 200
    rbody = rotated.json()
    new_qc = rbody["inviteCodes"]["quality_checker"]
    new_mem = rbody["inviteCodes"]["member"]
    assert new_qc.startswith("UNNATI-QC-")
    assert new_mem.startswith("UNNATI-MEM-")
    assert new_qc != old_qc
    assert new_mem != old_mem

    # Old rotated-out code must be rejected
    old_join = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": old_qc,
            "member_name": "Meena",
            "phone": "9812345678",
            "preferred_language": "hi",
        },
    )
    assert old_join.status_code == 400

    # New rotated code works and joins the exact same group
    new_join = client.post(
        "/api/auth/join-invite",
        json={
            "invite_code": new_mem,
            "member_name": "Pooja Pawar",
            "phone": "9812345679",
            "preferred_language": "hi",
        },
    )
    assert new_join.status_code == 200
    assert new_join.json()["group_id"] == gid
    assert new_join.json()["role"] == "member"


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
