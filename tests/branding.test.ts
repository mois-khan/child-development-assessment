import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";

import {
  RESERVED_SLUGS,
  brandMarkFor,
  isValidSlug,
  logoObjectPath,
  logoUrl,
  snapshotFromRow,
  suggestSlug,
  type BrandSnapshot,
} from "@/lib/branding";

const root = join(__dirname, "..");
const topLevelDirs = (dir: string) =>
  readdirSync(join(root, dir), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name.replace(/^\(.*\)$/, "")) // route groups don't occupy a URL segment
    .filter(Boolean);

const brand: BrandSnapshot = {
  displayName: "VIP International",
  logoPath: "b1/logo-1.png",
  coordinatorName: "Asha",
  coordinatorPhone: "+91 90000 00001",
  introTalkUrl: "https://vip.example/intro",
};

describe("isValidSlug", () => {
  test("accepts lowercase words joined by hyphens", () => {
    assert.equal(isValidSlug("vip-intl"), true);
    assert.equal(isValidSlug("abc"), true);
  });
  test("rejects uppercase, too short, edge hyphens, dots and reserved words", () => {
    for (const bad of ["VIP", "ab", "-ab", "ab-", "a.b", "dashboard", "", "a".repeat(41)]) {
      assert.equal(isValidSlug(bad), false, bad);
    }
  });
  test("every top-level route and public folder is reserved", () => {
    for (const name of [...topLevelDirs("app"), ...topLevelDirs("public")]) {
      if (/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(name)) {
        assert.ok(RESERVED_SLUGS.includes(name), `"${name}" must be in RESERVED_SLUGS`);
      }
    }
  });
  test("RESERVED_SLUGS matches the database list in 0037", () => {
    const sql = readFileSync(join(root, "supabase/migrations/0037_school_franchise.sql"), "utf8");
    const body = sql.match(/is_reserved_school_slug[\s\S]*?array\[([\s\S]*?)\]/)?.[1] ?? "";
    const dbList = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    assert.deepEqual([...RESERVED_SLUGS].sort(), dbList);
  });
});

describe("suggestSlug", () => {
  test("lowercases and hyphenates the school name", () => {
    assert.equal(suggestSlug("VIP International School!", new Set()), "vip-international-school");
  });
  test("adds a numeric suffix when taken", () => {
    assert.equal(suggestSlug("VIP", new Set(["vip"])), "vip-2");
    assert.equal(suggestSlug("VIP", new Set(["vip", "vip-2"])), "vip-3");
  });
  test("falls back to school-<id> for names with no usable letters", () => {
    assert.equal(suggestSlug("विद्या", new Set(), "1a2b3c4d-0000"), "school-1a2b3c4d");
    assert.match(suggestSlug("विद्या", new Set()), /^school-[a-z0-9]{8}$/);
  });
  test("never suggests a reserved or invalid slug", () => {
    assert.equal(isValidSlug(suggestSlug("Dashboard", new Set(), "abcdef12")), true);
    assert.equal(isValidSlug(suggestSlug("A", new Set(), "abcdef12")), true);
    assert.equal(isValidSlug(suggestSlug("x".repeat(80), new Set())), true);
  });
});

describe("snapshotFromRow", () => {
  test("maps the stored snake_case brand", () => {
    assert.deepEqual(
      snapshotFromRow({
        display_name: "VIP International",
        logo_path: "b1/logo-1.png",
        coordinator_name: "Asha",
        coordinator_phone: "+91 90000 00001",
        intro_talk_url: "https://vip.example/intro",
      }),
      brand,
    );
  });
  test("returns null for missing or malformed values", () => {
    assert.equal(snapshotFromRow(null), null);
    assert.equal(snapshotFromRow("junk"), null);
    assert.equal(snapshotFromRow({ logo_path: "x" }), null);
  });
  test("treats empty optional fields as absent", () => {
    const s = snapshotFromRow({ display_name: "A", logo_path: "", intro_talk_url: "" });
    assert.equal(s?.logoPath, null);
    assert.equal(s?.introTalkUrl, null);
    assert.equal(s?.coordinatorPhone, "");
  });
});

describe("brandMarkFor", () => {
  test("no brand is the KDSP mark", () => {
    assert.deepEqual(brandMarkFor(null), { kind: "kdsp" });
  });
  test("a brand without a logo shows its name as text", () => {
    assert.deepEqual(brandMarkFor({ ...brand, logoPath: null }), { kind: "text", text: "VIP International" });
  });
  test("a brand with a logo shows the logo", () => {
    const mark = brandMarkFor(brand);
    assert.equal(mark.kind, "logo");
    if (mark.kind === "logo") {
      assert.match(mark.src, /\/storage\/v1\/object\/public\/school-logos\/b1\/logo-1\.png$/);
      assert.equal(mark.alt, "VIP International");
    }
  });
});

describe("logo paths", () => {
  test("every upload gets a new object name in the school's folder", () => {
    assert.equal(logoObjectPath("b1", "png", 1), "b1/logo-1.png");
    assert.notEqual(logoObjectPath("b1", "png"), logoObjectPath("b1", "png", 1));
  });
  test("logoUrl is null without a path", () => {
    assert.equal(logoUrl(null), null);
  });
});
