import { ORIGIN_LABEL, type Origin } from "@/lib/origin";

/**
 * Small tag saying how a student or parent came to the platform. Profiles
 * only — it is never printed on a report. `onDark` is for the purple hero.
 */
export function OriginTag({ origin, onDark = false, className = "" }: { origin: Origin; onDark?: boolean; className?: string }) {
  const tone =
    origin === "school_added"
      ? onDark ? "bg-white/15 text-white" : "bg-[var(--accent-soft)] text-accent"
      : origin === "school_link"
        ? onDark ? "bg-white/15 text-white" : "bg-sky-50 text-sky-700"
        : onDark ? "bg-white/10 text-white/80" : "bg-surface-3 text-ink-3";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone} ${className}`}>
      {ORIGIN_LABEL[origin]}
    </span>
  );
}
