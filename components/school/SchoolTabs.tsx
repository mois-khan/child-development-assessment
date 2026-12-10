"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Shell } from "@/components/ui";

const TABS = [
  { href: "/school", label: "Students" },
  { href: "/school/parents", label: "Parents" },
  { href: "/school/branding", label: "Branding" },
] as const;

/** The school portal's three sections. */
export function SchoolTabs() {
  const path = usePathname();
  return (
    <Shell width="wide">
      <nav aria-label="School portal" className="mt-6 flex gap-1 border-b border-line">
        {TABS.map((t) => {
          const active = path === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold ${
                active ? "border-[var(--brand-600)] text-ink" : "border-transparent text-ink-3 hover:text-ink"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </Shell>
  );
}

/** Shown on every school tab while the account is suspended. */
export function SuspendedNotice() {
  return (
    <Shell width="wide">
      <div
        role="status"
        className="mt-6 rounded-[var(--radius)] px-4 py-3 text-sm font-semibold"
        style={{ background: "var(--st-consult-soft)", color: "var(--st-consult)" }}
      >
        This school account is suspended. Contact the programme team to reactivate it.
      </div>
    </Shell>
  );
}
