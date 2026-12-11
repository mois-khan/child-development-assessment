import type { Metadata } from "next";

/**
 * Metadata overrides for public school-host pages: the root layout's title,
 * PWA manifest and icons all carry KDSP's name and mark.
 */
export const WHITE_LABEL_METADATA: Metadata = {
  title: "School Portal",
  description: "A ten-minute milestone assessment for children aged 0–6, with a detailed report.",
  manifest: null,
  icons: null,
  appleWebApp: { capable: true, title: "School Portal" },
};
