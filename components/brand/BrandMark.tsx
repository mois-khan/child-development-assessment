"use client";

import Link from "next/link";
import { brandMarkFor } from "@/lib/branding";
import { Wordmark } from "@/components/ui/wordmark";
import { BrandTitle, useBrand } from "./BrandProvider";

/** The app's mark: KDSP wordmark, a school's logo, or its name as text. */
export function BrandMark({ height = 34 }: { height?: number }) {
  const mark = brandMarkFor(useBrand());
  if (mark.kind === "kdsp") return <Wordmark height={height} />;
  if (mark.kind === "logo") {
    // Plain <img>: logos are user uploads on Supabase storage, any aspect ratio.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={mark.src} alt={mark.alt} style={{ height, width: "auto", maxWidth: 200 }} className="object-contain" />;
  }
  return (
    <span className="font-bold text-ink" style={{ fontSize: Math.round(height * 0.5), lineHeight: `${height}px` }}>
      {mark.text}
    </span>
  );
}

/** Header home link, labelled for whichever brand is showing. */
export function BrandHomeLink() {
  const brand = useBrand();
  return (
    <Link
      href="/"
      aria-label={`${brand?.displayName ?? "Kaushalya Developmental Screening Platform"}: home`}
      className="shrink-0"
    >
      <BrandTitle />
      <BrandMark />
    </Link>
  );
}

/** Renders its children only on KDSP (unbranded) screens. */
export function KdspOnly({ children }: { children: React.ReactNode }) {
  return useBrand() ? null : <>{children}</>;
}

/** Minimal white-label footer for school-branded screens. */
export function SchoolFooter() {
  const brand = useBrand();
  if (!brand) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-8 text-xs text-white/60">
      <p>
        © {new Date().getFullYear()} {brand.displayName}
        {brand.coordinatorPhone && <> · Admissions: {brand.coordinatorPhone}</>}
      </p>
      <p>A screening tool, not a medical diagnosis.</p>
    </div>
  );
}
