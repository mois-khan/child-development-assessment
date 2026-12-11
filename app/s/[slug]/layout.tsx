import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getPublicBrand } from "@/lib/data/school-brand-public";
import { BrandOverride } from "@/components/brand/BrandProvider";
import { WHITE_LABEL_METADATA } from "@/lib/school-host-metadata";

/**
 * school.<domain>/<slug>[/join] — resolved on the server so an unknown or
 * suspended link is a real 404, and so link previews (WhatsApp, SMS) show
 * the school's name rather than the root layout's KDSP title.
 */
const brandFor = cache(async (slug: string) => getPublicBrand(slug).catch(() => null));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const brand = await brandFor((await params).slug);
  const name = brand?.displayName ?? "School Portal";
  return { ...WHITE_LABEL_METADATA, title: name, appleWebApp: { capable: true, title: name } };
}

export default async function SchoolLayout({
  params,
  children,
}: {
  params: Promise<{ slug: string }>;
  children: ReactNode;
}) {
  const brand = await brandFor((await params).slug);
  if (!brand) notFound();
  return <BrandOverride brand={brand}>{children}</BrandOverride>;
}
