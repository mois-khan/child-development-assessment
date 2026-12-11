import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOOL_PORTAL_BRAND, screenBrand, type BrandSnapshot } from "@/lib/branding";

// Final review I1: on the school host, KDSP must never be the fallback —
// not while the account loads, and not for an account with no school.
const vip: BrandSnapshot = {
  displayName: "VIP", logoPath: null, coordinatorName: "", coordinatorPhone: "", introTalkUrl: null,
};

test("an override always wins", () => {
  assert.equal(screenBrand({ override: null, profileBrand: vip, onSchoolHost: true }), null);
  assert.equal(screenBrand({ override: vip, profileBrand: null, onSchoolHost: false }), vip);
});

test("the account's brand comes next", () => {
  assert.equal(screenBrand({ override: undefined, profileBrand: vip, onSchoolHost: true }), vip);
});

test("school host falls back to the neutral portal mark, never KDSP", () => {
  assert.equal(screenBrand({ override: undefined, profileBrand: null, onSchoolHost: true }), SCHOOL_PORTAL_BRAND);
});

test("main host falls back to KDSP", () => {
  assert.equal(screenBrand({ override: undefined, profileBrand: null, onSchoolHost: false }), null);
});
