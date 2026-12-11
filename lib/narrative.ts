import { DOMAIN_BY_CODE } from "@/content/domains";
import { STAGE_BY_ID } from "@/content/stages";
import type { AssessmentResult, Child, DomainScore } from "./types";
import { formatAge, formatExactAge } from "./age";
import { getCmsText } from "./cms";
import type { BrandSnapshot } from "./branding";
import { scoreDisplay, laggingMilestones, needsMedicalConsultation, videoMilestones } from "./scoring";

export function headline(result: AssessmentResult, child: Child): string {
  const name = child.name;
  switch (result.overallStatus) {
    case "A++":
    case "A+":
      return `${name} is ahead of the chart across the board.`;
    case "A":
      return `${name} is developing well across all six areas.`;
    case "A-":
      return `${name} is developing well, with a few milestones still to cover.`;
    case "A--":
      return `${name} is growing steadily, and some areas would benefit from focused support.`;
    case "very_weak":
      return `${name} would benefit from focused developmental support.`;
    case "extremely_weak":
      return `${name} requires prompt, structured developmental support.`;
    case "severely_weak":
      return `${name} requires immediate, intensive developmental support.`;
  }
}

export function summary(result: AssessmentResult, child: Child): string[] {
  const name = child.name;
  const age = formatExactAge(result.assessedExactMonths);
  const paras: string[] = [];

  paras.push(
    result.corrected
      ? `${name} is ${formatAge(result.chronologicalMonths)} old. Because ${name} was born early, this report compares them against a corrected age of ${age}, which is the standard way to read development for children born before 37 weeks.`
      : `${name} is ${age} old. This report places them on the Developmental Profile (seven stages of brain development, checked across six areas) and compares where they are against the age the chart expects each stage to be reached.`,
  );

  if (result.suppressDq) {
    paras.push(
      `At this age, small differences between babies are very normal and week-to-week change is fast, so we have not put a single number on ${name}'s development. What follows is simply the stage ${name} has already reached in each area, and what comes next.`,
    );
    return paras;
  }

  const strong = result.strengths
    .map((c) => DOMAIN_BY_CODE[c].name.toLowerCase())
    .join(" and ");
  const focus = result.focusAreas
    .map((c) => DOMAIN_BY_CODE[c].name.toLowerCase())
    .join(" and ");

  switch (result.overallStatus) {
    case "A++":
    case "A+":
      paras.push(
        strong
          ? `${name} has reached every stage we looked at earlier than the chart expects, and is furthest ahead in ${strong}.`
          : `${name} has reached every stage we looked at earlier than the chart expects, with an even profile across all six areas.`,
      );
      paras.push(
        `There is nothing here that needs acting on. The activities below are pitched at the stage above, so they stay worth doing.`,
      );
      break;

    case "A":
      paras.push(
        strong
          ? `Across the six areas, ${name} is reaching each stage at or before the age the chart expects, and is particularly strong in ${strong}.`
          : `Across the six areas, ${name} is reaching each stage at the age the chart expects, with an even profile and no area standing out as a concern.`,
      );
      paras.push(
        `There is nothing here that needs acting on. The activities below are simply good next things to play at together.`,
      );
      break;

    case "A-":
      paras.push(
        strong
          ? `${name} is close to the age the chart expects, and is particularly strong in ${strong}.`
          : `${name} is close to the age the chart expects across the six areas.`,
      );
      paras.push(
        `A few milestones are still to be covered. The activities below are good ones to play at together.`,
      );
      break;

    case "A--":
      paras.push(
        strong
          ? `It is worth saying first that ${name} is doing genuinely well in ${strong}.`
          : `${name} has real strengths to build on, and this report is a starting point rather than a verdict.`,
      );
      paras.push(
        `${capitalise(focus)} ${result.focusAreas.length > 1 ? "are" : "is"} behind the age the chart expects for the stage ${name} has reached. That is worth working on rather than waiting on. We would suggest the activities below every day.`,
      );
      break;

    case "very_weak":
      paras.push(
        strong
          ? `${name} is doing well in ${strong}, and that is a genuine strength to build on.`
          : `Every child has strengths to build on, and this report is a starting point rather than a verdict.`,
      );
      paras.push(
        `${capitalise(focus)} ${result.focusAreas.length > 1 ? "are" : "is"} more than one full chart box behind the age expectation. We recommend structured practice and a developmental screening discussion with a qualified professional.`,
      );
      break;

    case "extremely_weak":
    case "severely_weak":
      paras.push(
        strong
          ? `${name} is doing well in ${strong}, and that is a genuine strength to build on.`
          : `Every child has strengths to build on, and this report is a starting point rather than a verdict.`,
      );
      paras.push(
        `Several areas are substantially behind the age expectation. We recommend arranging an assessment with a developmental paediatrician or child therapist, who can review these results properly in person. This is a screening result, not a diagnosis, but it is worth acting on promptly.`,
      );
      paras.push(
        `In the meantime, the activities below are still worth doing, and early support makes a real difference at this age.`,
      );
      break;
  }

  return paras;
}

/** "manual", not "Manual Competence": the report wording adds "competence" itself. */
function plainDomain(code: DomainScore["domain"]): string {
  return DOMAIN_BY_CODE[code].name.toLowerCase().replace(/ competence$/, "");
}

export function domainNote(score: DomainScore, child: Child): string {
  const name = child.name;
  const domainCode = score.domain; // e.g. "vision", "auditory"
  const domainName = plainDomain(score.domain);

  const vars = { name, domain: domainName };

  // Above 140% the report prints "Excellent" instead of a grade (scoreDisplay),
  // so it gets its own wording rather than the A++ text.
  if (scoreDisplay(score.percent * 100).excellent) {
    return getCmsText(
      `domain_note_${domainCode}_excellent`,
      `${name} shows excellent, far-beyond-age progress in the ${domainName} competence.`,
      vars,
    );
  }

  switch (score.status) {
    case "A++":
      return getCmsText(`domain_note_${domainCode}_a_plus_plus`, `${name} demonstrates a much-beyond-age progress in the ${domainName} competence.`, vars);
    case "A+":
      return getCmsText(`domain_note_${domainCode}_a_plus`, `${name} demonstrates beyond-age progress in the ${domainName} competence.`, vars);
    case "A":
      return getCmsText(`domain_note_${domainCode}_a`, `${name} demonstrates age appropriate progress in the ${domainName} competence.`, vars);
    case "A-":
      return getCmsText(`domain_note_${domainCode}_a_minus`, `${name} is slightly below age appropriate progress in the ${domainName} competence, with a few milestones still to cover.`, vars);
    case "A--":
      return getCmsText(`domain_note_${domainCode}_a_minus_minus`, `${name} falls under a mild developmental gap category in the ${domainName} competence.`, vars);
    case "very_weak":
      return getCmsText(`domain_note_${domainCode}_very_weak`, `${name} shows a significant developmental gap in ${domainName} competence and would benefit from focused support.`, vars);
    case "extremely_weak":
      return getCmsText(`domain_note_${domainCode}_extremely_weak`, `${name} shows an extremely significant developmental gap in ${domainName} competence and needs prompt, structured support.`, vars);
    case "severely_weak":
      return getCmsText(`domain_note_${domainCode}_severely_weak`, `${name} shows a severe developmental gap in ${domainName} competence and needs immediate, intensive support.`, vars);
  }
  return "";
}

export function nextSteps(result: AssessmentResult, child: Child): string[] {
  const steps: string[] = [];
  const gap = result.assessedMonths < 24 ? 3 : 6;
  steps.push(
    `Run this assessment again in ${gap} months to see how ${child.name} has moved. Progress between two reports tells you far more than any single report.`,
  );

  if (result.focusAreas.length > 0) {
    steps.push(
      `Pick two or three activities from the focus areas and do them most days. A little and often beats a long session once a week.`,
    );
  }

  if (result.overallStatus === "A--") {
    steps.push(
      `Take this report to your next appointment with your doctor and ask about a developmental screening.`,
    );
  }

  if (result.overallStatus === "very_weak") {
    steps.push(
      `Discuss this report with your doctor or a child development professional so you can agree on the most useful next support.`,
    );
  }

  if (result.overallStatus === "extremely_weak" || result.overallStatus === "severely_weak") {
    steps.push(
      `Ask your doctor to refer you to a developmental paediatrician, or contact a child development centre directly. You do not need to wait for a referral to ask.`,
    );
  }

  steps.push(
    `Talk to your doctor sooner if ${child.name} loses a skill they used to have, stops responding to sound, or stops making eye contact. Those are worth checking straight away, whatever this report says.`,
  );

  return steps;
}

/**
 * The urgent-work sentence that opens the overall recommendation when any
 * milestone below the age line is unfilled. Empty when nothing is lagging.
 */
export function laggingRecommendation(result: AssessmentResult, child: Child): string {
  const lagging = laggingMilestones(result);
  if (lagging.length === 0) return "";
  const list =
    lagging.length === 1
      ? `${lagging[0]}`
      : `${lagging.slice(0, -1).join(", ")} and ${lagging[lagging.length - 1]}`;
  return getCmsText(
    "report_lagging_recommendation",
    "{name} needs to urgently work on milestone{plural} {milestones} to cover up the lag using the videos given in the summary of the relevant competence.",
    { name: child.name, milestones: list, plural: lagging.length === 1 ? "" : "s" },
  );
}

/** Shown under a competence graded Very weak or lower; empty otherwise. */
export function medicalConsultationNote(score: DomainScore, child: Child): string {
  if (!needsMedicalConsultation(score)) return "";
  return getCmsText(
    "report_medical_consultation",
    "We recommend an immediate medical consultation for {name}'s {domain} competence.",
    { name: child.name, domain: plainDomain(score.domain) },
  );
}

/** Tells parents which of two videos to start with; empty unless there are two. */
export function milestoneOrderNote(score: DomainScore, ageMonths: number): string {
  const [lower, higher] = videoMilestones(score, ageMonths);
  if (!higher) return "";
  return getCmsText(
    "report_milestone_order",
    "First cover the lag of milestone {lower}, then move on to cover the lag of milestone {higher}.",
    { lower: String(lower.number), higher: String(higher.number) },
  );
}

export const REPORT_GUIDE_TITLE = "UNDERSTANDING KECCT REPORT";

export const REPORT_GUIDE_POINTS: string[] = [
  "Please check the details on page 1 and ensure the same are correct.",
  "The child’s age is marked on the report as the dotted line. The competencies derived from the answers to the questionnaire are displayed as the coloured / shaded portions under related competency column.",
  "Page 2 shows the overall competencies spectrum of the child. The score of all the six competencies is given in the last row under the individual competency. The combined overall score and grade is given on the right side top corner, as per the following legend.",
  "Wherever a lag is detected in any competency milestone/s, the relevant QR is given in the summary. Scanning the QR will open the video which explains the activities to be done to cover up the lag.",
  "While working to cover up the lag/s, the parents can join the child in the relevant Kaushalya Genius Kid Program course by scanning the QR code on the last page of this report under the recommendation. The course begins with a 7 days free demo.",
];

// One "grade|range" pair per line.
export const REPORT_GUIDE_LEGEND = ["Excellent|above 140%", "A++|120-140%", "A+|100-120%", "A|100%", "A-|80-100%", "A- -|60-80%"].join("\n");

export interface ReportGuide {
  title: string;
  points: string[];
  legend: { grade: string; range: string }[];
}

/**
 * Parent-facing "how to read this report" notes that make up page 2
 * (admin-editable). A school report gets its own title and point 5 and
 * never names the programme.
 */
export function getReportGuide(brand: BrandSnapshot | null = null, childName = ""): ReportGuide {
  const points = REPORT_GUIDE_POINTS.map((d, i) => getCmsText(`report_guide_${i + 1}`, d));
  return {
    title: brand
      ? whiteLabel(getCmsText("report_guide_title_school", SCHOOL_GUIDE_TITLE), SCHOOL_GUIDE_TITLE)
      : getCmsText("report_guide_title", REPORT_GUIDE_TITLE),
    points: brand
      ? points.map((p, i) =>
          i === 4 ? guidePoint5(childName, brand)! : whiteLabel(p, whiteLabel(REPORT_GUIDE_POINTS[i], "")),
        )
      : points,
    legend: getCmsText("report_guide_legend", REPORT_GUIDE_LEGEND)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [grade, range] = l.split("|");
        return { grade: (grade ?? "").trim(), range: (range ?? "").trim() };
      }),
  };
}

export const MILESTONE_SOURCE = "Milestones adopted from the Glenn Doman Brain Development Profile.";

export function getMilestoneSource(): string {
  return getCmsText("report_milestone_source", MILESTONE_SOURCE);
}

export const DISCLAIMER =
  "This is a developmental screening tool, not a diagnosis. It is based on parent report and is designed to show where a child may benefit from extra support or a closer look by a professional. It cannot diagnose any condition. If you have concerns about your child's development, speak to your doctor, whatever this report says.";

export function getDisclaimer(): string {
  return getCmsText("report_disclaimer", DISCLAIMER);
}

// ─── school-branded reports (franchise white-label, 0037/0038) ─────────────

/**
 * Makes report text safe for a school-branded report: the report acronyms
 * lose their K (KECCTRA → ECCTRA, KECCT → ECCT), and text that names the
 * programme itself — which admins can type into any CMS block — is replaced
 * by `fallback`.
 */
export function whiteLabel(text: string, fallback: string): string {
  if (/kaushalya|kgkp|kdsp/i.test(text)) return fallback;
  return text.replace(/\bKECCT/g, "ECCT");
}

const SCHOOL_GUIDE_TITLE = "UNDERSTANDING ECCT REPORT";
const SCHOOL_TITLE = "{name}'S ECCTRACTION PLAN (PHASE {phase})";
const SCHOOL_GUIDE_5 =
  "While working to cover up the lag/s, the parents can join {name} in the age-appropriate class at any branch of {school} by contacting the Admissions Coordinator ({coordinator_phone}). Details are given on the last page of this report under the recommendation, where you can also scan the QR code to listen to the introductory talk about the school.";
const SCHOOL_RECOMMENDATION =
  "For further enhancement of {name}'s IQ and all-round growth, you may join {name} in the appropriate grade at {school}. Please contact the Admissions Coordinator on {coordinator_phone}, or scan the QR code to listen to the introductory talk about the school.";

function fill(template: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce((t, [k, v]) => t.replace(new RegExp(`{${k}}`, "g"), v), template);
}

/**
 * CMS text for a school report. The guard judges the admin's template, before
 * variables go in: a child may really be called Kaushalya, and that must not
 * blank the text or discard the admin's wording.
 */
function schoolText(key: string, defaultTemplate: string, vars: Record<string, string>): string {
  return fill(whiteLabel(getCmsText(key, defaultTemplate), whiteLabel(defaultTemplate, "")), vars);
}

function schoolVars(name: string, brand: BrandSnapshot): Record<string, string> {
  return {
    name,
    school: brand.displayName,
    // Never leave "()" in print when a school hasn't set its number yet.
    coordinator_phone: brand.coordinatorPhone.trim() || "via the school office",
  };
}

/** The report's running title (page 2 onwards). */
export function reportTitle(name: string, phaseRoman: string, brand: BrandSnapshot | null): string {
  if (!brand) return `${name}'S KAUSHALYA ECCTRACTION PLAN (PHASE ${phaseRoman})`;
  const vars = { name, phase: phaseRoman };
  return schoolText("report_title_school", SCHOOL_TITLE, vars);
}

/** Page 2, point 5 for a school report; null = keep the KDSP point. */
export function guidePoint5(name: string, brand: BrandSnapshot | null): string | null {
  if (!brand) return null;
  const vars = schoolVars(name, brand);
  return schoolText("report_guide_5_school", SCHOOL_GUIDE_5, vars);
}

/** Last page, the paragraph that replaces the KGKP course recommendation. */
export function schoolRecommendation(name: string, brand: BrandSnapshot): string {
  const vars = schoolVars(name, brand);
  return schoolText("report_school_recommendation", SCHOOL_RECOMMENDATION, vars);
}

export function disclaimerFor(brand: BrandSnapshot | null): string {
  return brand ? whiteLabel(getDisclaimer(), DISCLAIMER) : getDisclaimer();
}

export function milestoneSourceFor(brand: BrandSnapshot | null): string {
  return brand ? whiteLabel(getMilestoneSource(), MILESTONE_SOURCE) : getMilestoneSource();
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function months(n: number): string {
  if (n >= 24 && Number.isInteger(n / 12)) {
    const y = n / 12;
    return `${y} year${y === 1 ? "" : "s"}`;
  }
  return `${n} month${n === 1 ? "" : "s"}`;
}

export function overallSummary(result: AssessmentResult, child: Child, brand: BrandSnapshot | null = null): string {
  const gradeText: Record<AssessmentResult["overallStatus"], string> = {
    "A++": "well beyond expectation",
    "A+": "beyond expectation",
    "A": "as expected",
    "A-": "slightly below expectation",
    "A--": "with a mild developmental gap",
    very_weak: "with a significant developmental gap",
    extremely_weak: "with an extremely significant developmental gap",
    severely_weak: "with a severe developmental gap",
  };

  const defaultText = "The KECCTRA report indicates that {name} is developing {grade} for his/her age.";
  
  const vars = {
    name: child.name,
    grade: gradeText[result.overallStatus],
    age: formatExactAge(result.assessedExactMonths)
  };
  if (scoreDisplay(result.overallDq ?? 0).excellent) {
    const excellentText = "The KECCTRA report indicates that {name} is developing excellently, far beyond expectation for his/her age.";
    return brand
      ? schoolText("report_overall_summary_excellent", excellentText, vars)
      : getCmsText("report_overall_summary_excellent", excellentText, vars);
  }
  return brand
    ? schoolText("report_overall_summary", defaultText, vars)
    : getCmsText("report_overall_summary", defaultText, vars);
}
