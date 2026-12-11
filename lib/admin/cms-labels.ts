/**
 * How the admin "Report Narratives" page names a CMS block. The database keys
 * (`report_guide_3`, `domain_note_vision_a_plus`) are an implementation detail:
 * an editor sees a plain title, the group it belongs to and where it prints.
 */
export const GENERAL_GROUPS = [
  "Page 1 · Cover",
  "Page 2 · Parent guide",
  "Competence pages · Support notes",
  "Last page · Summary and recommendation",
  "Disclaimer and sources",
  "School-branded reports",
  "Other",
] as const;
export type GeneralGroup = (typeof GENERAL_GROUPS)[number];

export interface BlockInfo {
  title: string;
  group: string;
  /** One line: where this text appears on the report. */
  where: string;
}

const GENERAL: Record<string, BlockInfo> = {
  report_guide_title: { title: "Guide heading", group: "Page 2 · Parent guide", where: "Heading above the parent guide on page 2." },
  report_guide_1: { title: "Guide · point 1", group: "Page 2 · Parent guide", where: "First point of the parent guide on page 2." },
  report_guide_2: { title: "Guide · point 2", group: "Page 2 · Parent guide", where: "Second point of the parent guide on page 2." },
  report_guide_3: { title: "Guide · point 3", group: "Page 2 · Parent guide", where: "Third point; the grade legend prints under it." },
  report_guide_legend: { title: "Grade legend", group: "Page 2 · Parent guide", where: "Table of grades and ranges under guide point 3. One “grade|range” per line." },
  report_guide_4: { title: "Guide · point 4", group: "Page 2 · Parent guide", where: "Fourth point of the parent guide on page 2." },
  report_guide_5: { title: "Guide · point 5", group: "Page 2 · Parent guide", where: "Fifth point of the parent guide on page 2." },
  report_medical_consultation: { title: "Medical consultation line", group: "Competence pages · Support notes", where: "Under a competence graded Very weak or lower." },
  report_milestone_order: { title: "Which video first", group: "Competence pages · Support notes", where: "When a competence has two milestone videos." },
  report_overall_summary: { title: "Overall summary", group: "Last page · Summary and recommendation", where: "Overall result sentence, shown for every grade up to 140%." },
  report_overall_summary_excellent: { title: "Overall summary · Excellent", group: "Last page · Summary and recommendation", where: "Overall result sentence when the overall score is above 140%." },
  report_lagging_recommendation: { title: "Recommendation · lagging milestones", group: "Last page · Summary and recommendation", where: "Opening sentence of the recommendation when milestones are lagging." },
  report_disclaimer: { title: "Disclaimer", group: "Disclaimer and sources", where: "Bottom of the last page of every report." },
  report_milestone_source: { title: "Milestone source line", group: "Disclaimer and sources", where: "Second paragraph of the disclaimer." },
  report_title_school: { title: "Report title", group: "School-branded reports", where: "Page 1 heading on a school's report." },
  report_guide_title_school: { title: "Guide heading", group: "School-branded reports", where: "Page 2 guide heading on a school's report." },
  report_guide_5_school: { title: "Guide · point 5", group: "School-branded reports", where: "Page 2 point 5 on a school's report." },
  report_school_recommendation: { title: "Recommendation", group: "School-branded reports", where: "Replaces the course paragraph on the last page of a school's report." },
};

const GRADES: { suffix: string; title: string }[] = [
  { suffix: "_excellent", title: "Excellent · above 140%" },
  { suffix: "_a_plus_plus", title: "A++ · 120–140%" },
  { suffix: "_a_plus", title: "A+ · 100–120%" },
  { suffix: "_a_minus_minus", title: "A- - · 60–80%" },
  { suffix: "_a_minus", title: "A- · 80–100%" },
  { suffix: "_a", title: "A · 100%" },
  { suffix: "_very_weak", title: "Very weak · 40–60%" },
  { suffix: "_extremely_weak", title: "Extremely weak · 20–40%" },
  { suffix: "_severely_weak", title: "Severely weak · 0–20%" },
];

/** Best to weakest, so an editor reads a competence from the top. */
const GRADE_ORDER = ["_excellent", "_a_plus_plus", "_a_plus", "_a", "_a_minus", "_a_minus_minus", "_very_weak", "_extremely_weak", "_severely_weak"];

const sentence = (id: string) => {
  const words = id.replace(/^report_/, "").split("_").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function describeBlock(id: string): BlockInfo {
  if (GENERAL[id]) return GENERAL[id];
  if (id.startsWith("domain_note_")) {
    const grade = GRADES.find((g) => id.endsWith(g.suffix));
    if (grade) {
      return { title: grade.title, group: "Competence note", where: "The competence's summary on its report page when it has this grade." };
    }
  }
  return { title: sentence(id), group: "Other", where: "" };
}

export function sortDomainBlocks<T extends { id: string }>(blocks: T[]): T[] {
  const rank = (id: string) => {
    // `_a_minus_minus` and `_a_plus_plus` must be matched before their prefixes.
    const hit = GRADE_ORDER.map((suffix, i) => ({ suffix, i }))
      .filter(({ suffix }) => id.endsWith(suffix))
      .sort((a, b) => b.suffix.length - a.suffix.length)[0];
    return hit ? hit.i : GRADE_ORDER.length;
  };
  return [...blocks].sort((a, b) => rank(a.id) - rank(b.id));
}
