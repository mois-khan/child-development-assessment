import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { describeBlock, GENERAL_GROUPS, sortDomainBlocks } from "@/lib/admin/cms-labels";

describe("describeBlock", () => {
  test("general blocks get a plain title, a group and where they appear", () => {
    const b = describeBlock("report_guide_3");
    assert.match(b.title, /guide/i);
    assert.equal(b.group, "Page 2 · Parent guide");
    assert.ok(b.where.length > 0);
  });
  test("grade notes read as the grade, never as the key", () => {
    assert.equal(describeBlock("domain_note_vision_excellent").title, "Excellent · above 140%");
    assert.equal(describeBlock("domain_note_vision_a_plus_plus").title, "A++ · 120–140%");
    assert.equal(describeBlock("domain_note_hand_severely_weak").title, "Severely weak · 0–20%");
  });
  test("no title ever shows an underscore-separated key", () => {
    for (const id of [
      "report_disclaimer", "report_guide_1", "report_guide_legend", "report_guide_title_school",
      "report_lagging_recommendation", "report_medical_consultation", "report_milestone_order",
      "report_milestone_source", "report_overall_summary", "report_overall_summary_excellent",
      "report_school_recommendation", "report_title_school", "domain_note_language_a_minus_minus",
    ]) {
      assert.doesNotMatch(describeBlock(id).title, /_/, id);
    }
  });
  test("an unknown key still gets a readable title and the Other group", () => {
    const b = describeBlock("report_something_new");
    assert.equal(b.title, "Something new");
    assert.equal(b.group, "Other");
  });
  test("every group a block can fall in is listed in order", () => {
    assert.ok((GENERAL_GROUPS as readonly string[]).includes(describeBlock("report_disclaimer").group));
    assert.ok((GENERAL_GROUPS as readonly string[]).includes("Other"));
  });
});

describe("sortDomainBlocks", () => {
  test("Excellent first, then best to weakest", () => {
    const ids = ["_severely_weak", "_a", "_excellent", "_a_plus_plus", "_very_weak", "_a_minus", "_a_plus", "_a_minus_minus", "_extremely_weak"]
      .map((s) => ({ id: `domain_note_vision${s}` }));
    assert.deepEqual(
      sortDomainBlocks(ids).map((b) => b.id.replace("domain_note_vision", "")),
      ["_excellent", "_a_plus_plus", "_a_plus", "_a", "_a_minus", "_a_minus_minus", "_very_weak", "_extremely_weak", "_severely_weak"],
    );
  });
});
