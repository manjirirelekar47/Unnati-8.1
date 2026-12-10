"""Integration & security tests for private role-based /api/profile/me and live allocation wiring."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db.database import UnnatiDatabase, get_db
from app.main import create_app
from app.mocks.seed_data import (
    GROUP_1_ID,
    MEMBER_G1_CHECKER_ID,
    MEMBER_G1_LEADER_ID,
    MEMBER_G1_MEMBER_ID,
    ORDER_G1_GARMENTS_ID,
)


def _make_client(db_path: str = ":memory:") -> tuple[TestClient, UnnatiDatabase]:
    db = UnnatiDatabase(db_path=db_path)
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app), db


def test_self_only_profile_privacy_and_seeded_defaults() -> None:
    client, _ = _make_client()

    # Seeded demo session reports profileCompleted=True
    mem_session = client.post("/api/auth/session", json={"role": "member"}).json()
    assert mem_session["profileCompleted"] is True
    mem_token = mem_session["accessToken"]

    # Member reading /api/profile/me ignores arbitrary query params targeting Leader
    me_res = client.get(
        f"/api/profile/me?user_id={MEMBER_G1_LEADER_ID}&role=leader",
        headers={"Authorization": f"Bearer {mem_token}"},
    )
    assert me_res.status_code == 200
    me_body = me_res.json()
    assert me_body["user_id"] == MEMBER_G1_MEMBER_ID
    assert me_body["role"] == "member"
    assert me_body["profile_completed"] is True
    assert me_body["invite_codes"] == {}

    # Seeded Leader gets group invite codes & shg info
    leader_session = client.post("/api/auth/session", json={"role": "leader"}).json()
    leader_res = client.get(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {leader_session['accessToken']}"},
    )
    assert leader_res.status_code == 200
    lbody = leader_res.json()
    assert lbody["user_id"] == MEMBER_G1_LEADER_ID
    assert lbody["role"] == "leader"
    assert lbody["does_production"] is False
    assert lbody["invite_codes"]["quality_checker"] == "UNNATI-QC-482"
    assert lbody["invite_codes"]["member"] == "UNNATI-MEM-482"

    # Seeded QC gets specialties & empty invite codes
    qc_session = client.post("/api/auth/session", json={"role": "checker"}).json()
    qc_res = client.get(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {qc_session['accessToken']}"},
    )
    assert qc_res.status_code == 200
    qbody = qc_res.json()
    assert qbody["user_id"] == MEMBER_G1_CHECKER_ID
    assert qbody["role"] == "quality_checker"
    assert qbody["invite_codes"] == {}
    assert "garments" in qbody["inspection_specialties"]


def test_onboarding_profile_completion_and_sqlite_persistence(tmp_path) -> None:
    db_file = str(tmp_path / "profile_persist.db")
    client1, db1 = _make_client(db_path=db_file)

    # New SHG Leader starts with profile_completed=False
    created = client1.post(
        "/api/groups/create",
        json={
            "group_name": "Nari Shakti SHG",
            "leader_name": "Savita More",
            "phone": "9823011901",
            "preferred_language": "mr",
        },
    ).json()
    assert created["profile_completed"] is False
    leader_token = created["accessToken"]
    qc_code = created["invites"]["quality_checker"]
    mem_code = created["invites"]["member"]

    # Leader updates SHG details + production toggle
    saved_leader = client1.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={
            "shg_name": "Nari Shakti Bachat Gat",
            "village_area": "Khed, Pune",
            "group_upi_id": "narishakti@okaxis",
            "does_production": True,
            "skills": [{"name": "stitching", "level": "experienced"}],
            "daily_hours": 4.5,
        },
    )
    assert saved_leader.status_code == 200
    lprofile = saved_leader.json()
    assert lprofile["profile_completed"] is True
    assert lprofile["shg_name"] == "Nari Shakti Bachat Gat"
    assert lprofile["village_area"] == "Khed, Pune"
    assert lprofile["group_upi_id"] == "narishakti@okaxis"
    assert lprofile["does_production"] is True

    # Member & QC join via invite -> both start with profile_completed=False
    joined_mem = client1.post(
        "/api/auth/join-invite",
        json={
            "invite_code": mem_code,
            "member_name": "Asha Patil",
            "phone": "9823011902",
            "preferred_language": "mr",
        },
    ).json()
    assert joined_mem["profile_completed"] is False

    saved_mem = client1.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {joined_mem['accessToken']}"},
        json={
            "skills": [{"name": "stitching", "level": "expert"}],
            "daily_hours": 7.0,
            "available_for_orders": True,
            "upi_id": "asha@upi",
        },
    )
    assert saved_mem.status_code == 200
    assert saved_mem.json()["skills"][0]["score"] == 100

    joined_qc = client1.post(
        "/api/auth/join-invite",
        json={
            "invite_code": qc_code,
            "member_name": "Meera Kadam",
            "phone": "9823011903",
            "preferred_language": "hi",
        },
    ).json()
    assert joined_qc["profile_completed"] is False

    saved_qc = client1.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {joined_qc['accessToken']}"},
        json={
            "inspection_specialties": ["garments", "food"],
            "upi_id": "meera.qc@upi",
        },
    )
    assert saved_qc.status_code == 200
    assert saved_qc.json()["profile_completed"] is True
    assert saved_qc.json()["inspection_specialties"] == ["garments", "food"]

    db1._conn.close()

    # Re-open from SQLite file and confirm full persistence
    client2, db2 = _make_client(db_path=db_file)
    reloaded_mem = client2.get(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {joined_mem['accessToken']}"},
    ).json()
    assert reloaded_mem["profile_completed"] is True
    assert reloaded_mem["daily_hours"] == 7.0
    assert reloaded_mem["upi_id"] == "asha@upi"
    assert reloaded_mem["skills"] == [{"name": "stitching", "level": "expert", "score": 100}]

    reloaded_leader = client2.get(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {leader_token}"},
    ).json()
    assert reloaded_leader["shg_name"] == "Nari Shakti Bachat Gat"
    assert reloaded_leader["village_area"] == "Khed, Pune"
    assert reloaded_leader["group_upi_id"] == "narishakti@okaxis"
    db2._conn.close()


def test_member_and_leader_profiles_drive_live_allocation_scoring_and_exclusions() -> None:
    client, _ = _make_client()

    leader_token = client.post("/api/auth/session", json={"role": "leader"}).json()["accessToken"]
    mem_a_token = client.post("/api/auth/session", json={"role": "member"}).json()["accessToken"]

    # 1. With seeded Leader does_production=False, Leader is excluded as Coordinator only on packaging
    pack_alloc_1 = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={"requiredSkill": "packaging", "quantityRequired": 20},
    ).json()
    excluded_by_id = {e["member_id"]: e for e in pack_alloc_1["excludedMembers"]}
    assert MEMBER_G1_LEADER_ID in excluded_by_id
    assert excluded_by_id[MEMBER_G1_LEADER_ID]["reason_code"] == "coordinator_only"
    assert "Coordinator only" in excluded_by_id[MEMBER_G1_LEADER_ID]["reason"]

    # 2. Set Member A stitching proficiency to Beginner (60) -> check skillScore 0.60
    client.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {mem_a_token}"},
        json={
            "skills": [{"name": "stitching", "level": "beginner"}],
            "daily_hours": 7.0,
            "available_for_orders": True,
        },
    )
    alloc_beginner = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={"requiredSkill": "stitching", "quantityRequired": 30},
    ).json()
    mem_a_beginner_card = next(
        a for a in alloc_beginner["assignments"] if a["memberId"] == MEMBER_G1_MEMBER_ID
    )
    assert float(mem_a_beginner_card["skillScore"]) == 0.6

    # 3. Upgrade Member A stitching proficiency to Expert (100) -> skillScore rises to 1.0
    client.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {mem_a_token}"},
        json={
            "skills": [{"name": "stitching", "level": "expert"}],
            "daily_hours": 7.0,
            "available_for_orders": True,
        },
    )
    alloc_expert = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={"requiredSkill": "stitching", "quantityRequired": 30},
    ).json()
    mem_a_expert_card = next(
        a for a in alloc_expert["assignments"] if a["memberId"] == MEMBER_G1_MEMBER_ID
    )
    assert float(mem_a_expert_card["skillScore"]) == 1.0
    assert float(mem_a_expert_card["compositeScore"]) > float(mem_a_beginner_card["compositeScore"])

    # 4. Toggle Member A Busy This Week (available_for_orders=False) -> excluded cleanly
    client.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {mem_a_token}"},
        json={"available_for_orders": False},
    )
    alloc_busy = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={"requiredSkill": "stitching", "quantityRequired": 30},
    ).json()
    assert all(a["memberId"] != MEMBER_G1_MEMBER_ID for a in alloc_busy["assignments"])
    busy_excl = {e["member_id"]: e for e in alloc_busy["excludedMembers"]}
    assert busy_excl[MEMBER_G1_MEMBER_ID]["reason_code"] == "unavailable"
    assert "Busy" in busy_excl[MEMBER_G1_MEMBER_ID]["reason"]

    # 5. Toggle Leader does_production=True with packaging skill -> Leader becomes eligible
    client.put(
        "/api/profile/me",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={
            "does_production": True,
            "skills": [{"name": "packaging", "level": "expert"}],
            "daily_hours": 4.5,
            "shg_name": "Savitribai Collective Updated",
        },
    )
    pack_alloc_2 = client.post(
        f"/api/orders/{ORDER_G1_GARMENTS_ID}/allocate",
        headers={"Authorization": f"Bearer {leader_token}"},
        json={"requiredSkill": "packaging", "quantityRequired": 25},
    ).json()
    assert any(a["memberId"] == MEMBER_G1_LEADER_ID for a in pack_alloc_2["assignments"])
    orders_after = client.get(
        "/api/orders", headers={"Authorization": f"Bearer {leader_token}"}
    ).json()
    assert all(o["shgName"] == "Savitribai Collective Updated" for o in orders_after)
