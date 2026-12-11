# Competency Rating Logic

This document is the source of truth for competency percentages, grades, and
developmental summaries in the KGKP report. It records the stakeholder
agreement from the Competency Rating System Clarification meeting (27 Nov
2026), as amended in the GeniusKids Onboarding and Assessment meeting
(4 Dec 2026) and the scoring meeting of 6 Dec 2026.

## Core rule

Each competence is measured relative to the child's exact corrected-age
position on the report chart's dotted age line.

- The dotted age line is the expected performance for the child's age. Filling
  the chart exactly up to it scores 100%.
- Progress **above** the line adds **20 points per box** (a partial box adds its
  proportional share of 20), at every age.
- The exact corrected age determines the dotted-line position. Use
  `summariseAge()` and `stageProgressForAge()`; do not calculate age or line
  position in a UI component.

What is missing **below** the line is scored by age:

| Age | Rule |
| --- | --- |
| 1 month and under | **Share rule:** the space below the line is 100%, scored in proportion to how much is filled |
| 2.5 months and over | **Deduction rule:** 100, minus 20 for each box (or part of a box) not filled |
| Between 1 and 2.5 months | The two results are blended in proportion to age |

```text
expectedBoxes   = sum(expectedBoxProgress)
filledBelowLine = sum(min(actualBoxProgress, expectedBoxProgress))
boxesAboveLine  = sum(max(0, actualBoxProgress - expectedBoxProgress))

shareRule       = (filledBelowLine / expectedBoxes) * 100
deductionRule   = 100 - (expectedBoxes - filledBelowLine) * 20
weight          = clamp((ageMonths - 1) / 1.5, 0, 1)
belowLine       = shareRule * (1 - weight) + deductionRule * weight

competencyPercent = max(0, belowLine + boxesAboveLine * 20)
```

- **A competence with nothing achieved is 0%**, whatever the age.
- A newborn (`expectedBoxes = 0`) has nothing to miss below the line, so the
  below-line part is 100%.
- Retain fractional precision for calculation and averaging. Round only for
  display and grading, never before averaging.

Implementation: `measureAgainstAgeLine()` and `combineLinePercent()` in
`lib/scoring.ts`.

The 6 Dec meeting agreed the deduction rule from 2.5 months and that nothing
achieved is 0%. The blend was added on 8 Dec 2026 to remove the jump at 2.5
months and **still needs the client's confirmation**.

## Examples

```text
45 days, 1.333 boxes below the line, Phase I only:
  share 75, deduction 93.3, weight 1/3          = 81.1%  → A-

11.3 months, 3.86 boxes below the line, 2 filled:
  100 - 1.86 * 20                               = 62.8%  → A- -

33 months, 6.667 boxes below the line, 4.333 filled:
  100 - 2.333 * 20                              = 53.3%  → Very weak

7 days, Phases I and II complete:
  100 + (0.767 + 1) * 20                        = 135.3% → A++
```

Known limit: from 2.5 months, five or more missed boxes give 0%, so older
children with large gaps are not distinguished from one another.

## Approved grade cutovers

This is the scale printed in the report's parent guide (adopted 8 Dec 2026).
The percentage is **rounded to a whole number before grading**, so the grade
always agrees with the figure shown to the parent. A is exactly 100%; elsewhere
boundary values belong to the weaker tier.

| Rounded percentage | Grade | Developmental summary tier |
| --- | --- | --- |
| above 120% | A++ | Highly advanced |
| 101% to 120% | A+ | Advanced |
| 100% | A | Age appropriate |
| 81% to 99% | A- | Slightly below age level |
| 61% to 80% | A- - | Mild developmental gap |
| 41% to 60% | Very weak | Very weak |
| 21% to 40% | Extremely weak | Extremely weak |
| 0% to 20% | Severely weak | Severely weak |

**Display above 140% (client, 11 Dec).** Scores whose rounded percentage is above
140% are printed as the word **Excellent**, with no grade letter and no
percentage (`scoreDisplay()` in `lib/scoring.ts`). Underneath the status is still
`A++`, so narrative and CMS notes are unchanged; 120–140% still prints `A++` and
its figure. The parent guide's legend gains the line `Excellent|above 140%`.

The parent guide's legend stops at "A- -"; the three weak tiers below 60% are
unchanged from the earlier agreement.

Internal status codes are `A++`, `A+`, `A`, `A-`, `A--`, `very_weak`,
`extremely_weak`, `severely_weak`; CMS suffixes follow them (`A--` is
`a_minus_minus`). Focus areas and doctor follow-up start at `A--` (80% or lower).

## Geometry is authoritative

Use the calculated box shares and exact percentage, not approximate spoken box
counts or labels from older reports.

## Overall result

The overall percentage is the arithmetic average of the six unrounded
competency percentages:

```text
overallPercent = (C1 + C2 + C3 + C4 + C5 + C6) / 6
```

Classify the overall percentage using the same cutovers above. Round the final
percentage only when grading or displaying it.

## Narrative and CMS requirements

Every grade/tier must resolve to its own domain narrative. CMS text must be
available for all six canonical domain codes:

```text
vision, auditory, tactile, mobility, language, hand
```

The domain-note identifiers must follow this pattern:

```text
domain_note_{domain}_{grade}
```

The exact suffixes for the new tiers must be kept consistent in the type
system, scoring engine, narrative resolver, seed script, and migration. Do not
silently reuse an A-- narrative for very weak, extremely weak, or severely weak
results.

## Milestone videos and recommendations

- A competence gets a video (QR code) for each box below the age line that is
  partly or fully unfilled, **lowest first, two at most**.
- With two videos, the report says to cover the lower milestone first.
- **Very weak or lower:** the report recommends an immediate medical
  consultation and shows **only the lowest** unfilled milestone.
- The overall recommendation names exactly the milestones that have a video.

Implementation: `videoMilestones()` in `lib/scoring.ts`.

## Change control

Do not change these cutovers, the below-line rules, the 20-point
value of a box above the line, or age-line scoring
without explicit stakeholder approval. Update this document and the regression
tests in the same change as any approved modification.
