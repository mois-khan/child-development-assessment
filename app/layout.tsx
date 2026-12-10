import type { Metadata, Viewport } from "next";
import { Inter, Poetsen_One } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/provider";
import { InstallPrompt } from "@/components/InstallPrompt";
import { SchoolHostProvider } from "@/components/brand/BrandProvider";
import { isSchoolHost } from "@/lib/school-host";
import { WHITE_LABEL_METADATA } from "@/lib/school-host-metadata";
import { headers } from "next/headers";

/**
 * The KGKP brand's own two voices (see kgkpdesign.md).
 *
 * Inter carries the interface, body copy and every heading — neutral,
 * premium, and unambiguous at 12px, which is where a display face falls
 * apart. Poetsen One, the source site's rounded display face, is kept for
 * `.display` hero moments only; it ships a single weight (400).
 */
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const poetsen = Poetsen_One({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-poetsen",
  display: "swap",
});

const KDSP_METADATA: Metadata = {
  title: "Kaushalya Developmental Screening Platform",
  description:
    "A ten-minute milestone assessment for children aged 0–6, across six areas of brain development, with a keepsake report and activities to do at home.",
  manifest: "/manifest.json",
  icons: {
    icon: [{ url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  // iOS ignores the web manifest almost entirely — these are what actually
  // make "Add to Home Screen" open without Safari's own chrome around it.
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kaushalya",
  },
};

async function onSchoolHost(): Promise<boolean> {
  return isSchoolHost((await headers()).get("host"));
}

/** The school host is white-label: no KDSP title, manifest or icons there. */
export async function generateMetadata(): Promise<Metadata> {
  return (await onSchoolHost()) ? WHITE_LABEL_METADATA : KDSP_METADATA;
}

export const viewport: Viewport = {
  themeColor: "#4d1435",
};

import Script from "next/script";

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className={`${inter.variable} ${poetsen.variable}`}>
        <SchoolHostProvider onSchoolHost={await onSchoolHost()}>
          <AuthProvider>
            {children}
            <InstallPrompt />
          </AuthProvider>
        </SchoolHostProvider>
        <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
