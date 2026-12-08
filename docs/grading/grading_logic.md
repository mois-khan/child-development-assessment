# Competency Rating Logic

This document is the source of truth for competency percentages, grades, and
developmental summaries in the KGKP report. It records the stakeholder
agreement from the Competency Rating System Clarification meeting (27 Nov
2026), as amended in the GeniusKids Onboarding and Assessment meeting
(4 Dec 2026).

## Core rule

Each competence is measured relative to the child's exact corrected-age
position on the report chart's dotted age line.

- The dotted age line is the expected performance for the child's age.
- **The whole space below the age line is 100%.** Filling it up to the line
  scores 100%; every unfilled part of it lowers the score in proportion. Zero
  milestones below the line is 0%, whatever the child's age.
- Progress **above** the age line adds **20 points per box** (a partial box
  adds its proportional share of 20).
- The value of a box below the line therefore depends on age: a 45-day-old has
  1⅓ boxes below the line (each full box ≈ 75%), a 33-month-old has 6⅔ (each
  ≈ 15%).
- The exact corrected age determines the dotted-line position. Use
  `summariseAge()` and `stageProgressForAge()`; do not calculate age or line
  position in a UI component.

The calculation is:

```text
expectedBoxes   = sum(expectedBoxProgress)
filledBelowLine = sum(min(actualBoxProgress, expectedBoxProgress))
boxesAboveLine  = sum(max(0, actualBoxProgress - expectedBoxProgress))

competencyPercent = (filledBelowLine / expectedBoxes) * 100
                  + boxesAboveLine * 20
```

A newborn (`expectedBoxes = 0`) has nothing to miss below the line, so the
below-line part is 100%. Implementation: `measureAgainstAgeLine()` and
`combineLinePercent()` in `lib/scoring.ts`.

`actualBoxProgress` and `expectedBoxProgress` are values from 0 to 1. The
result must be clamped to a minimum of 0, but must retain fractional precision
for calculation and averaging. Round only for display and grading, never before averaging.

## Partial-box example

A 45-day-old (one third into Phase II, so 1⅓ boxes below the line):

```text
zero milestones:          0 / 1.333 * 100 = 0%     → Severely weak
Phase I only:             1 / 1.333 * 100 = 75%    → A- -
up to the line:       1.333 / 1.333 * 100 = 100%   → A
```

Under the previous 20-points-per-box rule the zero-milestone case scored 72%
(then graded A-), which is the error this amendment fixes.

A 33-month-old (two thirds into Phase VI-B, so 6⅔ boxes below the line) who
has Phases I–IV and one third of Phase V:

```text
4.333 / 6.667 * 100 = 65%  → A- -
```

A 7-day-old who completes Phases I and II:

```text
below: 0.233 / 0.233 * 100 = 100
above: (0.767 + 1) * 20     = 35.33
score                       = 135.33%  → A++
```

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

The parent guide's legend stops at "A- -"; the three weak tiers below 60% are
unchanged from the earlier agreement.

Internal status codes are `A++`, `A+`, `A`, `A-`, `A--`, `very_weak`,
`extremely_weak`, `severely_weak`; CMS suffixes follow them (`A--` is
`a_minus_minus`). Focus areas and doctor follow-up start at `A--` (80% or lower).

## Geometry is authoritative

Use the calculated geometric share and exact percentage, not approximate
spoken box counts or labels from older reports. Below the line, a box gap is
not a fixed number of points: its weight depends on how many boxes lie below
the child's age line.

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

## Change control

Do not change these cutovers, the below-line proportional rule, the 20-point
value of a box above the line, or age-line scoring
without explicit stakeholder approval. Update this document and the regression
tests in the same change as any approved modification.
