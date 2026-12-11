"use client";

import { use } from "react";
import { ReportDocument } from "@/components/ReportDocument";

/**
 * Report page. ReportDocument draws a frozen report from its own snapshot
 * (migration 0041), freezes an older one the first time it is opened, and
 * shows the archived PDF as the A4 sheet once one exists. There is nothing to
 * decide here any more.
 */
export default function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ReportDocument id={id} isAdmin={false} />;
}
