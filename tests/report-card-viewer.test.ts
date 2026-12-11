import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";

import { DOMAINS } from "@/content/domains";
import { cellFor, FIRST_STAGE } from "@/content/stages";
import { ReportCardViewer } from "@/components/report/ReportCardViewer";
import type { AssessmentResult, Child } from "@/lib/types";

Object.assign(globalThis, { React });

const child: Child = {
  name: "Priya",
  dob: "2022-08-28",
  gender: "girl",
};

const result: AssessmentResult = {
  assessedMonths: 51,
  assessedExactMonths: 51.3,
  chronologicalMonths: 51,
  corrected: false,
  startStage: FIRST_STAGE.id,
  stages: [FIRST_STAGE],
  domainScores: DOMAINS.map((domain) => ({
    domain: domain.code,
    achievedStage: FIRST_STAGE.id,
    cell: cellFor(FIRST_STAGE.id, domain.code),
    stagesAsked: [FIRST_STAGE.id],
    raw: 0,
    max: 1,
    percent: 0,
    stageProgress: {},
    neurologicalMonths: 0,
    dq: null,
    status: "severely_weak",
    achieved: [],
    notYet: [],
    details: {},
  })),
  overallDq: 43,
  overallStatus: "very_weak",
  overallRaisedBy: null,
  strengths: [],
  focusAreas: [],
  suppressDq: false,
  answeredCount: 0,
};

test("keeps the detailed-report action before support and makes the overview mobile-safe", () => {
  const markup = renderToStaticMarkup(
    React.createElement(ReportCardViewer, {
      child,
      result,
      startStage: FIRST_STAGE,
      ageExactMonths: 51.3,
      onShare: () => {},
      onDownload: () => {},
      onViewSheet: () => {},
    }),
  );
  const detailedReportIndex = markup.indexOf("View detailed report");
  const supportIndex = markup.indexOf("Activities to help");

  assert.ok(detailedReportIndex >= 0);
  assert.ok(markup.indexOf("Six competencies") < detailedReportIndex);
  assert.ok(supportIndex > detailedReportIndex, "the main action comes before the long support section");
  assert.ok(supportIndex < markup.indexOf("Save PDF"));
  // quiet by default: plain weights, activities folded away until opened
  assert.doesNotMatch(markup, /font-black/);
  assert.doesNotMatch(markup, /<details[^>]*\sopen/);
  assert.doesNotMatch(markup, /Score for age/);
  assert.match(markup, /calm-type/);
});
