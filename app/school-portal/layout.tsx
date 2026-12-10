import type { Metadata } from "next";
import { WHITE_LABEL_METADATA } from "@/lib/school-host-metadata";

export const metadata: Metadata = WHITE_LABEL_METADATA;

export default function SchoolPortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
