import assert from "node:assert/strict";
import { test, describe, afterEach } from "node:test";

import { ITEMS } from "@/content/items";
import { BRAIN_STAGES } from "@/content/stages";
import { __setItemBankForTests } from "@/lib/item-bank";
import { invalidateCmsCache, seedCmsBank } from "@/lib/cms";
import { domainNote, overallSummary } from "@/lib/narrative";
import { scoreAssessment } from "@/lib/scoring";
import type { Child, ResponseValue } from "@/lib/types";

__setItemBankForTests(ITEMS);

const child: Child = { name: "Mia", dob: "2026-01-03", gender: "girl" };
const answers: Record<string, ResponseValue> = {};
for (const i of ITEMS) answers[i.id] = 1;
const stages = Object.fromEntries(
  ["vision", "auditory", "tactile", "mobility", "language", "hand"].map((d) => [d, BRAIN_STAGES.map((s) => s.id)]),
) as never;
const result = scoreAssessment({ child, assessedOn: "2026-11-01", responses: answers, details: {}, stagesByDomain: stages });
const vision = result.domainScores.find((d) => d.domain === "vision")!;

afterEach(() => invalidateCmsCache());

describe("Excellent (above 140%) wording comes from its own CMS blocks", () => {
  test("a competence above 140% uses domain_note_{domain}_excellent", () => {
    seedCmsBank({ domain_note_vision_excellent: "EXCELLENT NOTE for {name}", domain_note_vision_a_plus_plus: "A++ NOTE" });
    assert.equal(domainNote({ ...vision, percent: 1.6, status: "A++" }, child), "EXCELLENT NOTE for Mia");
  });

  test("a competence at 130% still uses the A++ note", () => {
    seedCmsBank({ domain_note_vision_excellent: "EXCELLENT NOTE", domain_note_vision_a_plus_plus: "A++ NOTE" });
    assert.equal(domainNote({ ...vision, percent: 1.3, status: "A++" }, child), "A++ NOTE");
  });

  test("with nothing in the CMS yet the default still reads as excellent", () => {
    seedCmsBank({});
    assert.match(domainNote({ ...vision, percent: 1.6, status: "A++" }, child), /excellent/i);
  });

  test("an overall result above 140% uses report_overall_summary_excellent", () => {
    seedCmsBank({ report_overall_summary_excellent: "OVERALL EXCELLENT {name}", report_overall_summary: "plain" });
    assert.equal(overallSummary({ ...result, overallDq: 160, overallStatus: "A++" }, child), "OVERALL EXCELLENT Mia");
    assert.equal(overallSummary({ ...result, overallDq: 130, overallStatus: "A++" }, child), "plain");
  });
});
