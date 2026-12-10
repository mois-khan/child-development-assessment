import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { BRAIN_STAGES } from "@/content/stages";
import type { BrandSnapshot } from "@/lib/branding";
import { reportName } from "@/lib/naming";
import type { AssessmentResult, Child } from "@/lib/types";
import {
  DISCLAIMER,
  disclaimerFor,
  getReportGuide,
  guidePoint5,
  milestoneSourceFor,
  overallSummary,
  reportTitle,
  schoolRecommendation,
  whiteLabel,
} from "@/lib/narrative";

// CMS is never primed in tests, so every call returns its shipped default.

const brand: BrandSnapshot = {
  displayName: "VIP International",
  logoPath: null,
  coordinatorName: "Asha",
  coordinatorPhone: "+91 90000 00001",
  introTalkUrl: "https://example.com/talk",
};

const KDSP = /kaushalya|kgkp|kdsp|kecct/i;

describe("reportTitle", () => {
  test("KDSP reports keep today's title", () => {
    assert.equal(reportTitle("ANU", "IV", null), "ANU'S KAUSHALYA ECCTRACTION PLAN (PHASE IV)");
  });
  test("school reports drop KAUSHALYA", () => {
    assert.equal(reportTitle("ANU", "IV", brand), "ANU'S ECCTRACTION PLAN (PHASE IV)");
  });
});

describe("guidePoint5", () => {
  test("names the school and the coordinator's number", () => {
    const text = guidePoint5("Anu", brand)!;
    assert.ok(text.includes("VIP International"));
    assert.ok(text.includes("+91 90000 00001"));
    assert.ok(text.includes("Anu"));
    assert.doesNotMatch(text, KDSP);
  });
  test("is null for KDSP reports (the existing point 5 stays)", () => {
    assert.equal(guidePoint5("Anu", null), null);
  });
  test("reads sensibly when the school has no coordinator number", () => {
    const text = guidePoint5("Anu", { ...brand, coordinatorPhone: "" })!;
    assert.ok(!text.includes("()"));
  });
});

describe("getReportGuide", () => {
  test("a school guide has five points, none naming the programme", () => {
    const guide = getReportGuide(brand, "Anu");
    assert.equal(guide.points.length, 5);
    assert.doesNotMatch(guide.title, KDSP);
    for (const p of guide.points) assert.doesNotMatch(p, KDSP);
  });
  test("the KDSP guide is unchanged", () => {
    const guide = getReportGuide();
    assert.equal(guide.title, "UNDERSTANDING KECCT REPORT");
    assert.match(guide.points[4], /Kaushalya Genius Kid Program/);
  });
});

describe("schoolRecommendation", () => {
  test("carries the child, school and phone", () => {
    const text = schoolRecommendation("Anu", brand);
    assert.ok(text.includes("Anu"));
    assert.ok(text.includes("VIP International"));
    assert.ok(text.includes("+91 90000 00001"));
    assert.doesNotMatch(text, KDSP);
  });
});

describe("disclaimer and source", () => {
  test("school variants never name the programme", () => {
    assert.doesNotMatch(disclaimerFor(brand), KDSP);
    assert.doesNotMatch(milestoneSourceFor(brand), KDSP);
  });
  test("KDSP reports keep the shipped text", () => {
    assert.equal(disclaimerFor(null), DISCLAIMER);
  });
});

describe("whiteLabel", () => {
  test("drops the K from the report acronyms", () => {
    assert.equal(whiteLabel("The KECCTRA report shows", "x"), "The ECCTRA report shows");
    assert.equal(whiteLabel("UNDERSTANDING KECCT REPORT", "x"), "UNDERSTANDING ECCT REPORT");
    assert.equal(whiteLabel("Tool: KECCTR", "x"), "Tool: ECCTR");
  });
  test("falls back when the text names the programme", () => {
    assert.equal(whiteLabel("Join the Kaushalya Genius Kid Program course", "neutral"), "neutral");
    assert.equal(whiteLabel("A KGKP course", "neutral"), "neutral");
  });
  test("leaves neutral text alone", () => {
    assert.equal(whiteLabel("Milestones from Glenn Doman.", "x"), "Milestones from Glenn Doman.");
  });
});

// Final review I8: a child may really be called Kaushalya. The guard must
// judge the template, not the child's name, or the text comes out blank.
describe("white-label guard and a child named Kaushalya", () => {
  test("title keeps the name", () => {
    assert.equal(reportTitle("KAUSHALYA", "IV", brand), "KAUSHALYA'S ECCTRACTION PLAN (PHASE IV)");
  });
  test("point 5 and recommendation keep the name", () => {
    assert.match(guidePoint5("Kaushalya", brand) ?? "", /Kaushalya/);
    assert.match(schoolRecommendation("Kaushalya", brand), /Kaushalya's IQ/);
  });
  test("overall summary is not blank", () => {
    const result = { overallStatus: "A", assessedExactMonths: 24 } as AssessmentResult;
    const text = overallSummary(result, { name: "Kaushalya" } as Child, brand);
    assert.match(text, /Kaushalya is developing as expected/);
    assert.doesNotMatch(text, /KECCT/);
  });
});

// Final review I2: the tab title is the saved PDF's file name.
describe("reportName", () => {
  const stage = BRAIN_STAGES.find(s => s.roman === "IV")!;
  test("KDSP report keeps its name", () => {
    assert.equal(reportName("Anu", stage), "Anu KDSP-IV Report");
  });
  test("school report never says KDSP", () => {
    assert.equal(reportName("Anu", stage, brand), "Anu ECCTR-IV Report");
  });
});
