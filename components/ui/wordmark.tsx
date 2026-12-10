import Image from "next/image";

/** The KDSP logo. Screens that may be school-branded use <BrandMark> instead. */
export function Wordmark({ height = 34, className = "" }: { height?: number; className?: string }) {
  return (
    <span className="brand-plate">
      <Image
        src="/kgk-logo.svg"
        alt="Kaushalya Developmental Screening Platform"
        width={Math.round(height * 1.62)}
        height={height}
        priority
        className={className}
        // Both axes declared so Next.js can keep the intrinsic aspect ratio.
        style={{ height, width: "auto", maxWidth: "none" }}
      />
    </span>
  );
}
