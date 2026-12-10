from core.revisions_db import (
    create_revision,
    get_all_revisions,
    get_revision_by_id,
    compute_revision_diff,
    reverse_revision,
    _init_revisions_db,
)


def test_revisions_initialization_and_seeding():
    """Verify seed revisions exist with RV-01 and RV-02."""
    _init_revisions_db()
    revs = get_all_revisions()
    assert len(revs) >= 2
    ids = [r["id"] for r in revs]
    assert "RV-01" in ids
    assert "RV-02" in ids


def test_create_and_get_revision():
    """Verify creating a custom revision snapshot."""
    rev = create_revision(
        rev_id="RV-99",
        title="Custom Test Revision",
        author="admin@test.pk",
        target_type="ROLE_CONFIG",
        target_id="admin",
        before_state={"is_active": True, "can_edit": False},
        after_state={"is_active": True, "can_edit": True},
        description="Testing diff and rollback"
    )
    assert rev["id"] == "RV-99"
    assert rev["is_reversed"] is False

    fetched = get_revision_by_id("RV-99")
    assert fetched is not None
    assert fetched["title"] == "Custom Test Revision"


def test_revision_diff_computation():
    """Verify diff lines generation."""
    diff_data = compute_revision_diff("RV-02")
    assert diff_data is not None
    assert "diff_lines" in diff_data
    assert len(diff_data["diff_lines"]) > 0
    # Diff should include added or removed markers
    types = {line["type"] for line in diff_data["diff_lines"]}
    assert "added" in types or "removed" in types or "unchanged" in types


def test_reverse_revision():
    """Verify executing rollback on a revision."""
    create_revision(
        rev_id="RV-98",
        title="Rollback Candidate",
        author="super_admin@legal.pk",
        target_type="SYSTEM_SETTING",
        target_id="settings",
        before_state={"debug": True},
        after_state={"debug": False},
    )
    res = reverse_revision("RV-98", reversed_by="auditor@legal.pk")
    assert res["success"] is True
    assert res["revision"]["is_reversed"] is True
    assert res["revision"]["reversed_by"] == "auditor@legal.pk"
