"use client";

import { use } from "react";
import { BrandMark } from "@/components/brand/BrandMark";
import { useBrand } from "@/components/brand/BrandProvider";
import { ButtonLink, Card, Footer, Section, Shell, TopBar } from "@/components/ui";

/** school.<domain>/<slug> — a school's landing page for its parents. */
/** school.<domain>/<slug> — a school's landing page for its parents. */
export default function SchoolLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const brand = useBrand();
  if (!brand) return null; // the layout 404s before this can happen
  // Relative on purpose: from /<slug> (school host) it resolves to
  // /<slug>/join, from /s/<slug> (no school host configured) to /s/<slug>/join.
  const joinHref = `${slug}/join`;
  return (
    <>
      <TopBar nav={false} />
      <main>
        <Section>
          <Shell width="narrow">
            <Card variant="clay" className="p-8 text-center">
              <div className="flex justify-center">
                <BrandMark height={72} />
              </div>
              <h1 className="mt-6">{brand.displayName}</h1>
              <p className="prose-read mx-auto mt-3 max-w-[42ch]">
                A ten-minute milestone assessment for your child, across six areas of brain
                development, with a detailed report you can keep.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <ButtonLink href={joinHref} size="lg">
                  Create an account
                </ButtonLink>
                <ButtonLink href={`${joinHref}?mode=signin`} size="lg" variant="secondary">
                  Sign in
                </ButtonLink>
              </div>
              {brand.coordinatorPhone && (
                <p className="mt-6 text-sm text-ink-2">
                  Questions? Admissions coordinator: {brand.coordinatorPhone}
                </p>
              )}
            </Card>
          </Shell>
        </Section>
      </main>
      <Footer />
    </>
  );
}
