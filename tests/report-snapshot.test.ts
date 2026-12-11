import assert from "node:assert/strict";
import { test, describe } from "node:test";

import { ITEMS } from "@/content/items";
import { __setItemBankForTests } from "@/lib/item-bank";
import { scoreAssessment } from "@/lib/scoring";
import {
  REPORT_SNAPSHOT_VERSION,
  assembleSnapshot,
  frozenCoursesFor,
  frozenVideosFor,
  parseSnapshot,
  type SnapshotSources,
} from "@/lib/report-snapshot";
import type { CourseRecommendation, MilestoneVideo } from "@/lib/types/recommendations";

const video = (over: Partial<MilestoneVideo>): MilestoneVideo => ({
  id: "v", stage_id: "s5", domain: "vision", title: "T", description: "", thumbnail_url: "",
  redirect_url: "https://v.test", sort_order: 0, is_active: true, created_by: null,
  created_at: "", updated_at: "", ...over,
});
const course = (over: Partial<CourseRecommendation>): CourseRecommendation => ({
  id: "c", stage_id: "s5", title: "C", subtitle: "", description: "", thumbnail_url: "",
  redirect_url: "https://c.test", sort_order: 0, is_active: true, created_by: null,
  created_at: "", updated_at: "", ...over,
} as CourseRecommendation);

function sources(over: Partial<SnapshotSources> = {}): SnapshotSources {
  const answered: Record<string, 0 | 1> = {};
  for (const item of ITEMS.slice(0, 40)) answered[item.id] = 1;
  return {
    record: {
      id: "a1",
      child: { id: "c1", name: "Mia", dob: "2026-01-03", gender: "girl", reference: "ADM-1" },
      contact: { phone: "9876543210", email: "p@example.com" },
      assessedOn: "2026-11-01",
      stagesByDomain: { vision: ["s4"], auditory: ["s4"], tactile: ["s4"], mobility: ["s4"], language: ["s4"], hand: ["s4"] },
      responses: answered,
      details: {},
      bankVersion: "1",
      completedAt: "2026-11-01T10:00:00Z",
      brand: null,
    },
    items: ITEMS,
    cms: { report_disclaimer: "Disclaimer v1" },
    videos: [video({ id: "v1", sort_order: 2 }), video({ id: "v2", sort_order: 1 }), video({ id: "v3", is_active: false })],
    courses: [course({ id: "c1" })],
    now: new Date("2026-11-01T10:05:00Z"),
    ...over,
  } as SnapshotSources;
}

describe("assembleSnapshot", () => {
  test("stores the result the scoring engine gives for that record", () => {
    __setItemBankForTests([]); // the snapshot must bring its own bank, not rely on a primed cache
    const snap = assembleSnapshot(sources());
    __setItemBankForTests(ITEMS);
    const direct = scoreAssessment({
      child: snap.record.child, assessedOn: snap.record.assessedOn,
      responses: snap.record.responses, details: snap.record.details,
      stagesByDomain: snap.record.stagesByDomain,
    });
    assert.deepEqual(snap.result, direct);
  });

  test("carries the version, the time it was frozen, the CMS text and the cards", () => {
    const snap = assembleSnapshot(sources());
    assert.equal(snap.version, REPORT_SNAPSHOT_VERSION);
    assert.equal(snap.frozenAt, "2026-11-01T10:05:00.000Z");
    assert.equal(snap.cms.report_disclaimer, "Disclaimer v1");
    assert.equal(snap.videos.length, 3);
    assert.equal(snap.courses.length, 1);
  });

  test("survives a JSON round trip unchanged (it is stored as jsonb)", () => {
    const snap = assembleSnapshot(sources());
    assert.deepEqual(parseSnapshot(JSON.parse(JSON.stringify(snap))), snap);
  });

  test("a later change to the CMS or the cards does not reach a snapshot already built", () => {
    const first = assembleSnapshot(sources());
    const frozen = JSON.stringify(first);
    assembleSnapshot(sources({ cms: { report_disclaimer: "Disclaimer v2" }, videos: [] }));
    assert.equal(JSON.stringify(first), frozen);
  });
});

describe("parseSnapshot", () => {
  test("rejects anything that is not a snapshot of a known version", () => {
    assert.equal(parseSnapshot(null), null);
    assert.equal(parseSnapshot({}), null);
    assert.equal(parseSnapshot({ version: 999, record: {}, result: {} }), null);
    assert.equal(parseSnapshot("nope"), null);
  });
});

describe("frozen cards", () => {
  const snap = assembleSnapshot(sources());
  test("videos: only active ones for that cell, lowest sort_order first — as the live query", () => {
    assert.deepEqual(frozenVideosFor(snap, "s5", "vision").map((v) => v.id), ["v2", "v1"]);
    assert.deepEqual(frozenVideosFor(snap, "s5", "auditory"), []);
  });
  test("courses: only active ones for that stage", () => {
    assert.deepEqual(frozenCoursesFor(snap, "s5").map((c) => c.id), ["c1"]);
    assert.deepEqual(frozenCoursesFor(snap, "s9"), []);
  });
});
