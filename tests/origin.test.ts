import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { ORIGIN_LABEL, originOf } from "@/lib/origin";

describe("originOf", () => {
  test("a child owned by the school itself was added by the school", () => {
    assert.equal(originOf({ ownerId: "s1", schoolId: "s1" }), "school_added");
  });
  test("a member parent's child came through the school link", () => {
    assert.equal(originOf({ ownerId: "p1", schoolId: "s1", ownerIsMember: true }), "school_link");
    assert.equal(originOf({ ownerId: "p1", ownerIsMember: true }), "school_link");
  });
  test("a parent with no school signed up directly", () => {
    assert.equal(originOf({ ownerId: "p1" }), "direct");
    assert.equal(originOf({ ownerId: "p1", schoolId: "s1", ownerIsMember: false }), "direct");
  });
  test("ownership by the school wins over membership", () => {
    assert.equal(originOf({ ownerId: "s1", schoolId: "s1", ownerIsMember: true }), "school_added");
  });
  test("every origin has a label", () => {
    assert.deepEqual(Object.keys(ORIGIN_LABEL).sort(), ["direct", "school_added", "school_link"]);
  });
});
