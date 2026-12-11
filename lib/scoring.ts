import {
  BRAIN_STAGES,
  STAGE_BY_ID,
  cellFor,
  stageAbove,
  stageBelow,
} from "@/content/stages";
import { DOMAINS } from "@/content/domains";
// The LIVE bank, not the shipped one: an admin who edits or retires a
// question in the item bank must have that reflected in what the walk asks
// AND in what the score counts. Reading two different banks in those two
// places is how a child passes a stage on screen and fails it in the report.
// Before lib/item-bank.ts has been primed (server render, first paint) these
// return the shipped bank unchanged — see the note at the top of that file.
import { liveItemsFor as itemsFor, liveScoredItemsFor as scoredItemsFor } from "@/lib/item-bank";
import {
  itemsFor as shippedItemsFor,
  scoredItemsFor as shippedScoredItemsFor,
} from "@/content/items";
import type {
  AssessmentResult,
  BrainStage,
  Child,
  DomainCode,
  DomainScore,
  Item,
  ResponseValue,
  Status,
  StatusCode,
} from "./types";
import { summariseAge } from "./age";
import { stageForAge, stageProgressForAge } from "./stage";

/* ────────────────────────────────────────────────────────────────────────────
 * How this engine works, in one place.
 *
 * The Developmental Profile chart (content/stages.ts) is the whole instrument.
 * For each of the six competences, the engine finds the highest of the seven
 * brain stages the child has actually reached, and then lets the chart say
 * what that means.
 *
 *   1. The child's corrected age picks a STARTING stage — the one whose
 *      average month is nearest their age. Nothing else is asked first.
 *
 *   2. For each competence independently, we ask that stage's questions.
 *      Every answer "yes" and we climb: ask the stage above, and keep
 *      climbing until a "no" appears or we run out of chart. A single "no"
 *      and we descend: ask the stage below, and keep descending until a
 *      clean sweep or we reach the bottom. The walk never changes direction,
 *      so it always terminates.
 *
 *   3. The highest stage passed — with every stage asked below it also passed
 *      — is the stage the child has reached. Partial credit from the stage
 *      above interpolates between the two, so a child halfway up does not have
 *      to round down a whole stage.
 *
 *   4. The chart classifies it. Reach stage IV by 6 months and the chart's
 *      superior column says superior; by 12 its average column says average;
 *      by 24 its slow column says slow. Past that the chart has nothing more
 *      to say, which is exactly where a professional should look.
 *
 * Worth knowing: the chart's slow column is always twice its average, and its
 * superior column is half (0.4× at stage II). So these four verdicts are the
 * same scale as the developmental quotient — 200, 100 and 50 — and the DQ and
 * the status can never disagree. That is a property of the chart, not a
 * coincidence, and it is why no threshold in this file was chosen by us.
 * ──────────────────────────────────────────────────────────────────────────*/

/**
 * Share of a phase's scored questions a child must answer "yes" to have
 * reached it.
 *
 * CLINICAL CONSTANT — set to 1.0 on Kaushalya's instruction: a single "no"
 * means the phase has not been reached, and the walk drops to the phase
 * below. Only a clean sweep climbs.
 *
 * What actually changed: most cells of the chart carry two or three
 * questions, where 0.75 already demanded every one of them. This bites only
 * on cells with four or more questions, which previously could absorb one
 * "no". The instrument is now strictly harder in those cells and never
 * easier, so expect quotients to sit a little lower across the board than
 * they did before — reports issued under the old threshold are not
 * comparable to reports issued under this one.
 */
export const PASS_THRESHOLD = 1;

/**
 * Below this age the ratio of neurological to actual age divides by something
 * too small to be stable, so no quotient is reported. The chart itself still
 * works — stage I begins at birth — so the profile is shown, just without a
 * number attached to it.
 */
/** Kept for compatibility with callers; exact-age scores are now shown from birth. */
export const MIN_AGE_FOR_DQ = 0;

/** A fully completed chart box beyond the child's exact age adds 20 points. */
export const POINTS_PER_STAGE = 20;

export const STATUSES: Record<StatusCode, Status> = {
  "A++": {
    code: "A++",
    label: "Highly Advanced",
    meaning: "Mastered current phase and multiple advanced milestones.",
  },
  "A+": {
    code: "A+",
    label: "Advanced",
    meaning: "Mastered current phase and showing advanced skills.",
  },
  "A": {
    code: "A",
    label: "Average",
    meaning: "Development is on proper phase according to their age.",
  },
  "A-": {
    code: "A-",
    label: "Slightly Below Average",
    meaning: "A few expected milestones are still to be covered.",
  },
  "A--": {
    code: "A- -",
    label: "Mild Developmental Gap",
    meaning: "Missed some expected milestones. Monitor closely.",
  },
  very_weak: {
    code: "Very weak",
    label: "Very weak",
    meaning: "More than one full phase behind the age expectation.",
  },
  extremely_weak: {
    code: "Extremely weak",
    label: "Extremely weak",
    meaning: "Several foundational phases are behind the age expectation.",
  },
  severely_weak: {
    code: "Severely weak",
    label: "Severely weak",
    meaning: "Substantial foundational support is needed.",
  },
};

export const STATUS_SEVERITY: Record<StatusCode, number> = {
  "A++": 0,
  "A+": 1,
  "A": 2,
  "A-": 3,
  "A--": 4,
  very_weak: 5,
  extremely_weak: 6,
  severely_weak: 7,
};


/**
 * The grade scale printed in the report's parent guide. A is exactly 100%;
 * elsewhere boundaries belong to the weaker tier. It grades the rounded figure
 * the parent sees, so "100%" can never be printed beside A-.
 * See docs/grading/grading_logic.md.
 */
export function statusFromPercent(exactPercent: number): StatusCode {
  const percent = Math.round(exactPercent);
  if (percent > 120) return "A++";
  if (percent > 100) return "A+";
  if (percent === 100) return "A";
  if (percent > 80) return "A-";
  if (percent > 60) return "A--";
  if (percent > 40) return "very_weak";
  if (percent > 20) return "extremely_weak";
  return "severely_weak";
}

/** Above this rounded percentage the report says "Excellent" instead of a grade and a figure. */
export const EXCELLENT_ABOVE_PERCENT = 140;

export interface ScoreDisplay {
  /** What is printed as the grade: "A+", "Very weak"… or "Excellent". */
  grade: string;
  /** The percentage as printed ("107%"), or "" when the grade says it all. */
  percent: string;
  excellent: boolean;
}

/**
 * How a score is shown to a parent. The grade underneath is still A++ (the
 * narrative and CMS notes key off it), but past 140% a figure like "207%"
 * reads as a mistake, so the report just says "Excellent" (client, 11 Dec).
 */
export function scoreDisplay(exactPercent: number): ScoreDisplay {
  const rounded = Math.round(exactPercent);
  if (rounded > EXCELLENT_ABOVE_PERCENT) return { grade: "Excellent", percent: "", excellent: true };
  return {
    grade: STATUSES[statusFromPercent(exactPercent)].code,
    percent: `${rounded}%`,
    excellent: false,
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * Reading one cell of the chart
 * ──────────────────────────────────────────────────────────────────────────*/

export interface CellResult {
  /** Share of scored questions answered as expected, 0–1. */
  value: number;
  answered: number;
  total: number;
  passed: boolean;
}

/**
 * How the child did on one stage of one competence.
 *
 * Inverted questions — the booklet's "are his arms and/or legs too tight or
 * too floppy?" — count backwards, so the parent can answer naturally and "no"
 * is what scores. Unanswered questions leave the denominator rather than
 * counting as "no".
 */
export function getScoredItems(
  stage: string,
  domain: DomainCode,
  responses: Record<string, ResponseValue>,
  assessedMonths?: number,
): Item[] {
  const live = scoredItemsFor(stage, domain, assessedMonths);
  if (live.some((i) => responses[i.id] !== undefined)) {
    return live;
  }
  const shipped = shippedScoredItemsFor(stage, domain, assessedMonths);
  if (shipped.some((i) => responses[i.id] !== undefined)) {
    return shipped;
  }
  return live.length > 0 ? live : shipped;
}

export function getItems(
  stage: string,
  domain: DomainCode,
  responses: Record<string, ResponseValue>,
  assessedMonths?: number,
): Item[] {
  const live = itemsFor(stage, domain, assessedMonths);
  if (live.some((i) => responses[i.id] !== undefined)) {
    return live;
  }
  const shipped = shippedItemsFor(stage, domain, assessedMonths);
  if (shipped.some((i) => responses[i.id] !== undefined)) {
    return shipped;
  }
  return live.length > 0 ? live : shipped;
}

export function readCell(
  stage: string,
  domain: DomainCode,
  responses: Record<string, ResponseValue>,
  assessedMonths?: number,
): CellResult {
  const items = getScoredItems(stage, domain, responses, assessedMonths);
  let raw = 0;
  let answered = 0;
  for (const item of items) {
    const v = responses[item.id];
    if (v === undefined) continue;
    raw += item.invert ? 1 - v : v;
    answered += 1;
  }
  const value = answered === 0 ? 0 : raw / answered;
  return {
    value,
    answered,
    total: items.length,
    passed: answered > 0 && value >= PASS_THRESHOLD,
  };
}

/** True once every scored question in a cell has an answer. */
export function cellComplete(
  stage: string,
  domain: DomainCode,
  responses: Record<string, ResponseValue>,
  assessedMonths?: number,
): boolean {
  const items = getScoredItems(stage, domain, responses, assessedMonths);
  return items.length > 0 && items.every((i) => responses[i.id] !== undefined);
}

/* ────────────────────────────────────────────────────────────────────────────
 * The ladder walk
 * ──────────────────────────────────────────────────────────────────────────*/

/** The stage a child of this age is asked about first, before anything else. */
export function startStageFor(assessedMonths: number): BrainStage {
  return stageForAge(assessedMonths);
}

function sortStages(ids: string[]): BrainStage[] {
  return ids
    .map((id) => STAGE_BY_ID[id])
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);
}

/**
 * The next stage to ask one competence about, or null when it has settled.
 *
 * The rule has no memory of which way it has been travelling, because it does
 * not need one: climb while the top of the range asked keeps passing, descend
 * while the bottom of it keeps failing, and stop when neither is true. A walk
 * that started upwards can never satisfy the descend condition (its bottom
 * stage passed), and one that started downwards can never satisfy the climb
 * condition (its top stage failed), so it cannot oscillate.
 */
export function nextStageFor(
  domain: DomainCode,
  stagesAsked: string[],
  responses: Record<string, ResponseValue>,
  assessedMonths: number,
): BrainStage | null {
  const asked = sortStages(stagesAsked);
  if (asked.length === 0) return startStageFor(assessedMonths);

  const lowest = asked[0];
  const highest = asked[asked.length - 1];

  // Never move on from a stage that is still half answered.
  if (!cellComplete(highest.id, domain, responses, assessedMonths)) return null;
  if (!cellComplete(lowest.id, domain, responses, assessedMonths)) return null;

  if (readCell(highest.id, domain, responses, assessedMonths).passed) {
    return stageAbove(highest); // null at the top of the chart — settled there
  }
  if (!readCell(lowest.id, domain, responses, assessedMonths).passed) {
    return stageBelow(lowest); // null at the bottom of the chart — settled there
  }
  return null;
}

/**
 * The stage this competence has settled at: the highest one passed, with every
 * stage asked below it also passed.
 *
 * Null means the child did not pass the lowest stage we asked about. After a
 * full walk that can only happen at stage I, since the descent does not stop
 * until it finds a pass or runs out of chart.
 */
export function achievedStageFor(
  domain: DomainCode,
  stagesAsked: string[],
  responses: Record<string, ResponseValue>,
  assessedMonths: number,
): { stage: BrainStage | null; nextAsked: BrainStage | null } {
  const asked = sortStages(stagesAsked).filter(
    (s) => readCell(s.id, domain, responses, assessedMonths).answered > 0,
  );
  if (asked.length === 0) return { stage: null, nextAsked: null };

  let baseIdx = -1;
  for (let i = 0; i < asked.length; i++) {
    if (readCell(asked[i].id, domain, responses, assessedMonths).passed) baseIdx = i;
    else break; // the first stage not passed is the ceiling of what they have
  }

  return {
    stage: baseIdx === -1 ? null : asked[baseIdx],
    nextAsked: asked[baseIdx + 1] ?? null,
  };
}

/**
 * Neurological age in months for one competence.
 *
 * The stage reached sets the base — its average month, straight off the chart.
 * Partial credit on the stage above interpolates within it, so a child who has
 * fully reached stage IV (12 months) and answers half of stage V lands at
 * 12 + 0.5 × (18 − 12) = 15 months rather than rounding down to 12.
 */
export function neurologicalAge(
  domain: DomainCode,
  stagesAsked: string[],
  responses: Record<string, ResponseValue>,
  assessedMonths: number,
): number {
  const { stage, nextAsked } = achievedStageFor(
    domain,
    stagesAsked,
    responses,
    assessedMonths,
  );

  // Did not pass even the lowest stage asked. Interpolate across the range
  // below it, which is everything we have no evidence about.
  if (!stage) {
    const lowest = sortStages(stagesAsked)[0];
    if (!lowest) return 0;
    const cell = readCell(lowest.id, domain, responses, assessedMonths);
    return cell.value * lowest.averageMonths;
  }

  if (!nextAsked) return stage.averageMonths; // reached the top of what we asked

  const cell = readCell(nextAsked.id, domain, responses, assessedMonths);
  return (
    stage.averageMonths + cell.value * (nextAsked.averageMonths - stage.averageMonths)
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Scoring against the red age line
 * ──────────────────────────────────────────────────────────────────────────*/

export interface AgeLineMeasure {
  /** Boxes the child is expected to have filled at their exact age (e.g. 1.4). */
  expectedBoxes: number;
  /** Share (0–1) of that expected space the child has actually filled. */
  belowLineShare: number;
  /** Boxes filled beyond the age line, partial boxes included (e.g. 1.77). */
  boxesAboveLine: number;
}

/**
 * Compares one competence's box fills with where the red age line sits.
 *
 * `stageProgress` is 0–1 per stage; `startOrder` and `ageProgress` locate the
 * line (a child of 45 days sits 1/3 of the way into Phase II: order 2, 0.33).
 */
export function measureAgainstAgeLine(
  stageProgress: Record<string, number>,
  startOrder: number,
  ageProgress: number,
): AgeLineMeasure {
  let expectedBoxes = 0;
  let filledBelow = 0;
  let boxesAboveLine = 0;
  for (const stage of BRAIN_STAGES) {
    const expected =
      stage.order < startOrder ? 1 : stage.order === startOrder ? ageProgress : 0;
    const actual = stageProgress[stage.id] ?? 0;
    expectedBoxes += expected;
    filledBelow += Math.min(actual, expected);
    boxesAboveLine += Math.max(0, actual - expected);
  }
  return {
    expectedBoxes,
    // A newborn has no space below the line yet, so there is nothing to miss.
    belowLineShare: expectedBoxes > 0 ? filledBelow / expectedBoxes : 1,
    boxesAboveLine,
  };
}

/** Below this age the space under the line is scored purely as a share of 100%. */
export const SHARE_RULE_UNTIL_MONTHS = 1;
/** From this age every missed box under the line simply costs 20 points. */
export const DEDUCTION_RULE_FROM_MONTHS = 2.5;

/**
 * Turns the age-line measurement into one percentage.
 *
 * Two rules for the space below the red line:
 *   - share rule (4 Dec 2026), for the youngest: that space is 100%, scored in
 *     proportion to how much of it is filled;
 *   - deduction rule (6 Dec 2026), from 2.5 months: start at 100 and take 20
 *     points off for each box, or part of a box, left unfilled.
 * Between 1 and 2.5 months the two are blended by age, so a child's score does
 * not jump on the day they turn 2.5 months. A competence with nothing achieved
 * is 0%. Each box filled above the line adds 20 points at every age.
 */
export function combineLinePercent(line: AgeLineMeasure, ageMonths: number): number {
  const { expectedBoxes, belowLineShare, boxesAboveLine } = line;
  if (expectedBoxes > 0 && belowLineShare === 0 && boxesAboveLine === 0) return 0;

  const shareRule = belowLineShare * 100;
  const deductionRule = 100 - expectedBoxes * (1 - belowLineShare) * POINTS_PER_STAGE;
  const weight = Math.min(
    1,
    Math.max(
      0,
      (ageMonths - SHARE_RULE_UNTIL_MONTHS) /
        (DEDUCTION_RULE_FROM_MONTHS - SHARE_RULE_UNTIL_MONTHS),
    ),
  );
  const below = shareRule * (1 - weight) + deductionRule * weight;

  return Math.max(0, below + boxesAboveLine * POINTS_PER_STAGE);
}

/** The most milestone videos one competence shows (6 Dec 2026). */
export const MAX_VIDEOS_PER_COMPETENCE = 2;

/** Very weak and below: the family is told to seek a medical consultation. */
export function needsMedicalConsultation(score: DomainScore): boolean {
  return STATUS_SEVERITY[score.status] >= STATUS_SEVERITY.very_weak;
}

export interface MilestoneBox {
  stageId: string;
  /** Chart number, as printed in the box's corner. */
  number: number;
}

/**
 * The milestones one competence gets a video (QR code) for: boxes below the red
 * age line that are partly or fully unfilled, lowest first. Two at most, or only
 * the lowest one when the competence needs a medical consultation.
 */
export function videoMilestones(score: DomainScore, ageMonths: number): MilestoneBox[] {
  const { stage: lineStage, progress: lineProgress } = stageProgressForAge(ageMonths);
  const lagging = BRAIN_STAGES.filter((stage) => {
    const expected =
      stage.order < lineStage.order ? 1 : stage.order === lineStage.order ? lineProgress : 0;
    return (score.stageProgress[stage.id] ?? 0) < expected;
  });
  return lagging
    .slice(0, needsMedicalConsultation(score) ? 1 : MAX_VIDEOS_PER_COMPETENCE)
    .map((stage) => ({ stageId: stage.id, number: cellFor(stage.id, score.domain).number }));
}

/**
 * The milestone numbers the overall recommendation names, across all six
 * competences. They are exactly the ones that have a video in the report.
 */
export function laggingMilestones(result: AssessmentResult): number[] {
  return result.domainScores
    .flatMap((score) => videoMilestones(score, result.assessedExactMonths))
    .map((box) => box.number)
    .sort((a, b) => a - b);
}

/* ────────────────────────────────────────────────────────────────────────────
 * The full result
 * ──────────────────────────────────────────────────────────────────────────*/

export interface ScoreInput {
  child: Child;
  assessedOn: string;
  responses: Record<string, ResponseValue>;
  details?: Record<string, string>;
  /** Stages actually presented, per competence, as the walk recorded them. */
  stagesByDomain: Record<DomainCode, string[]>;
}

export function scoreAssessment(input: ScoreInput): AssessmentResult {
  const { child, assessedOn, responses, stagesByDomain } = input;
  const details = input.details ?? {};
  const age = summariseAge(child.dob, assessedOn, child.gestationalWeeks);
  // The assessment walk uses this same exact corrected age to select the
  // starting phase. Whole completed months would put a 75-day-old in Phase II
  // instead of Phase III and makes a seven-day-old indistinguishable from a
  // newborn on the report.
  const months = age.assessedExact;
  const suppressDq = false;
  const expectedPosition = stageProgressForAge(months);

  const domainScores: DomainScore[] = DOMAINS.map((domain) => {
    const stageIds = stagesByDomain[domain.code] ?? [];
    const asked = sortStages(stageIds);
    const start = expectedPosition.stage;

    let raw = 0;
    let answered = 0;
    const achieved: Item[] = [];
    const notYet: Item[] = [];
    const observed: Record<string, string> = {};

    for (const stage of asked) {
      const items = getItems(stage.id, domain.code, responses, months);
      for (const item of items) {
        if (item.kind !== "yesno") {
          const note = details[item.id];
          if (note !== undefined && note !== "") observed[item.id] = note;
          continue;
        }
        const v = responses[item.id];
        if (v === undefined) continue;
        
        const asExpected = item.invert ? 1 - v : v;
        raw += asExpected;
        answered += 1;
        
        if (asExpected === 1) achieved.push(item);
        else notYet.push(item);

      }
    }

    const settled = achievedStageFor(
      domain.code,
      asked.map((stage) => stage.id),
      responses,
      months,
    );
    const highestPassedStage = settled.stage;
    const highestPassedOrder = highestPassedStage?.order ?? 0;
    const firstUnpassedOrder = highestPassedOrder + 1;
    const askedIds = new Set(asked.map((stage) => stage.id));

    // Keep phase completion separate from the final percentage. Previously
    // the report painted the next box with the overall score (for example,
    // 110% became a visually full Phase II box), which made the chart disagree
    // with the answers.
    const stageProgress = Object.fromEntries(
      BRAIN_STAGES.map((stage) => {
        if (stage.order <= highestPassedOrder) return [stage.id, 1];
        if (stage.order === firstUnpassedOrder && askedIds.has(stage.id)) {
          return [stage.id, readCell(stage.id, domain.code, responses, months).value];
        }
        return [stage.id, 0];
      }),
    ) as Record<string, number>;

    // Split the chart at the red age line. Below it: how much of the space the
    // child was expected to fill is actually filled. Above it: how many boxes
    // (or parts of boxes) the child has filled beyond their age.
    const line = measureAgainstAgeLine(stageProgress, start.order, expectedPosition.progress);
    // Keep partial-box precision for the grade and the six-competence average.
    // Rendering is responsible for rounding the percentage shown to families.
    const finalPercent = combineLinePercent(line, months);
    const status: StatusCode = statusFromPercent(finalPercent);

    const nMonths = neurologicalAge(
      domain.code,
      asked.map((s) => s.id),
      responses,
      months
    );

    return {
      domain: domain.code,
      achievedStage: highestPassedStage?.id ?? asked[0]?.id ?? start.id,
      cell: cellFor(highestPassedStage?.id ?? asked[0]?.id ?? start.id, domain.code),
      stagesAsked: asked.map((s) => s.id),
      raw,
      max: answered,
      percent: finalPercent / 100,
      stageProgress,
      neurologicalMonths: nMonths,
      dq: finalPercent,
      status,
      achieved,
      notYet,
      details: observed,
    };
  });

  const dqs = domainScores.map((d) => d.dq).filter((d): d is number => d !== null);
  const overallDq =
    dqs.length === 0 ? null : dqs.reduce((a, b) => a + b, 0) / dqs.length;
  // The client-approved overall result is the arithmetic average of the six
  // competences. Do not demote that grade because one competence is lower.
  const overallStatus: StatusCode = statusFromPercent(overallDq ?? 0);
  const overallRaisedBy = null;

  const { strengths, focusAreas } = pickHighlights(domainScores);
  const allStages = new Set(Object.values(stagesByDomain).flat());

  return {
    assessedMonths: age.assessedMonths,
    assessedExactMonths: months,
    chronologicalMonths: age.chronologicalMonths,
    corrected: age.corrected,
    startStage: startStageFor(months).id,
    stages: BRAIN_STAGES.filter((s) => allStages.has(s.id)),
    domainScores,
    overallDq,
    overallStatus,
    overallRaisedBy,
    strengths,
    focusAreas,
    suppressDq,
    answeredCount: domainScores.reduce((n, d) => n + d.max, 0),
  };
}

/**
 * Top two and bottom two competences — but only when the profile is uneven
 * enough for the labels to mean something. A child whose six competences all
 * land within a few points of each other does not have a weakness, and should
 * not be told they do.
 */
function pickHighlights(scores: DomainScore[]): {
  strengths: DomainCode[];
  focusAreas: DomainCode[];
} {
  const metric = (d: DomainScore) =>
    d.dq === null ? (STAGE_BY_ID[d.achievedStage]?.order ?? 0) * 20 : d.dq;
  const values = scores.map(metric);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const SPREAD = 10;

  const sorted = [...scores].sort((a, b) => metric(b) - metric(a));

  const strengths = sorted
    .filter((d) => metric(d) >= mean + SPREAD)
    .slice(0, 2)
    .map((d) => d.domain);

  const focusAreas = [...sorted]
    .reverse()
    .filter(
      (d) =>
        STATUS_SEVERITY[d.status] >= STATUS_SEVERITY["A--"] || metric(d) <= mean - SPREAD,
    )
    .slice(0, 2)
    .map((d) => d.domain);

  return { strengths, focusAreas };
}
