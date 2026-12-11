"use client";

import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
import { BrandOverride, SCHOOL_PORTAL_BRAND } from "@/components/brand/BrandProvider";
import { ButtonLink, Card, IconArrowRight, IconCheck, Section, Shell } from "@/components/ui";

/**
 * school.<domain>/ — what a school sees first when it is sent the portal link.
 * Neutral on purpose: no school is known yet, and the platform's own name is
 * never shown on the school host (see lib/school-host.ts).
 */
const STEPS = [
  {
    title: "Your school is set up",
    body: "The program team creates your school's login and a link with your name on it. You will get an email to choose your password.",
  },
  {
    title: "Families join through your link",
    body: "Share the link with parents. They sign up under your school's name, and you decide whom to approve if you cover the cost.",
  },
  {
    title: "Everyone gets a report",
    body: "A 10-minute assessment per child produces a 6-page report carrying your logo. You can open every report from your portal.",
  },
];

const BENEFITS = [
  "Reports branded with your school's logo and contact details",
  "Add your own students, or let parents join and add theirs",
  "See every parent and every finished report in one place",
  "Choose whether parents pay or the school covers the cost",
];

export default function SchoolPortalLanding() {
  return (
    <BrandOverride brand={SCHOOL_PORTAL_BRAND}>
      <header className="border-b border-line bg-surface">
        <Shell width="wide" className="flex items-center justify-between gap-4 py-3">
          <BrandMark height={30} />
          <ButtonLink href="/join" size="sm" variant="secondary" iconRight={<IconArrowRight size={16} />}>
            School sign in
          </ButtonLink>
        </Shell>
      </header>

      <main>
        <Section size="lg">
          <Shell width="wide">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-accent">School portal</p>
              <h1 className="mt-2">Child development assessments, under your school&rsquo;s name.</h1>
              <p className="lede mt-4">
                Give every family a clear picture of how their child is growing across six areas of
                development, in a report that carries your school&rsquo;s logo.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <ButtonLink href="/join" iconRight={<IconArrowRight size={17} />}>
                  Sign in to your school
                </ButtonLink>
                <Link href="#how" className="rounded-lg px-3 py-2 text-sm font-semibold text-accent transition-colors hover:bg-[var(--accent-soft)]">
                  See how it works
                </Link>
              </div>
              <p className="mt-4 text-sm text-ink-3">
                Schools join by invitation from the program team. Parents: use the link your school sent you.
              </p>
            </div>
          </Shell>
        </Section>

        <Section size="md" id="how">
          <Shell width="wide">
            <h2>How it works</h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <Card variant="clay" className="h-full">
                    <span className="grid size-8 place-items-center rounded-full bg-[var(--accent-soft)] text-sm font-bold text-accent">{i + 1}</span>
                    <h3 className="mt-3">{step.title}</h3>
                    <p className="mt-2 text-sm text-ink-2">{step.body}</p>
                  </Card>
                </li>
              ))}
            </ol>
          </Shell>
        </Section>

        <Section size="md">
          <Shell width="wide">
            <h2>What your school gets</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-3 text-ink-2">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-accent"><IconCheck size={13} /></span>
                  {b}
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <ButtonLink href="/join" iconRight={<IconArrowRight size={17} />}>Sign in to your school</ButtonLink>
            </div>
          </Shell>
        </Section>
      </main>
    </BrandOverride>
  );
}
