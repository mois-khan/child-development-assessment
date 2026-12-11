"use client";

import { createContext, useContext } from "react";
import type { ReportSnapshot } from "@/lib/report-snapshot";

/**
 * Set by ReportDocument when the report is frozen (migration 0041). The video
 * and course cards read their cards from it instead of querying the live
 * tables, so editing the CMS later never changes a report already given out.
 */
const FrozenReportContext = createContext<ReportSnapshot | null>(null);

export const FrozenReportProvider = FrozenReportContext.Provider;

export function useFrozenReport(): ReportSnapshot | null {
  return useContext(FrozenReportContext);
}
