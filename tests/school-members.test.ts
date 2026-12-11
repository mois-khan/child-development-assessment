import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { memberActions, reportsByParent, schoolLocked, summariseMembers, type SchoolReport } from "@/lib/school-members";

describe("memberActions", () => {
  test("a pending parent can be approved only when the school covers payment", () => {
    assert.deepEqual(memberActions("pending", "school_covers"), { approve: true, remove: true, restore: false });
    assert.deepEqual(memberActions("pending", "parent_pays"), { approve: false, remove: true, restore: false });
  });
  test("an approved parent can only be removed", () => {
    assert.deepEqual(memberActions("approved", "school_covers"), { approve: false, remove: true, restore: false });
  });
  test("a removed parent can be restored, in either payment mode", () => {
    assert.deepEqual(memberActions("removed", "parent_pays"), { approve: false, remove: false, restore: true });
    assert.deepEqual(memberActions("removed", "school_covers"), { approve: false, remove: false, restore: true });
  });
});

describe("summariseMembers", () => {
  test("counts each status", () => {
    assert.deepEqual(
      summariseMembers([{ status: "pending" }, { status: "approved" }, { status: "approved" }, { status: "removed" }]),
      { pending: 1, approved: 2, removed: 1 },
    );
  });
});

// Final review I7: a suspended school is locked out of its portal.
test("schoolLocked: only a suspended school account", () => {
  assert.equal(schoolLocked({ accountType: "school", school: { status: "suspended" } }), true);
  assert.equal(schoolLocked({ accountType: "school", school: { status: "active" } }), false);
  assert.equal(schoolLocked({ accountType: "parent", school: null }), false);
  assert.equal(schoolLocked(null), false);
});

describe("reportsByParent", () => {
  const row = (over: Partial<SchoolReport>): SchoolReport => ({
    assessmentId: "a",
    childId: "c",
    childName: "Kid",
    parentId: "p1",
    assessedOn: "2026-12-01",
    completedAt: "2026-12-01T10:00:00Z",
    ...over,
  });

  test("groups finished reports under their parent, newest first", () => {
    const grouped = reportsByParent(
      [
        row({ assessmentId: "old", completedAt: "2026-11-01T10:00:00Z" }),
        row({ assessmentId: "new", completedAt: "2026-12-05T10:00:00Z" }),
        row({ assessmentId: "other", parentId: "p2" }),
      ],
      "school",
    );
    assert.deepEqual(grouped.p1.map((r) => r.assessmentId), ["new", "old"]);
    assert.deepEqual(grouped.p2.map((r) => r.assessmentId), ["other"]);
  });

  test("leaves out unfinished assessments and the school's own students", () => {
    const grouped = reportsByParent(
      [row({ completedAt: null }), row({ assessmentId: "own", parentId: "school" })],
      "school",
    );
    assert.deepEqual(grouped, {});
  });
});
