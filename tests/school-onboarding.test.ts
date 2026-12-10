import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { checkLogoFile, validateBrandPatch } from "@/lib/branding";
import { parseInviteSchool } from "@/lib/school-invite";
import { schoolInviteEmail } from "@/lib/email/school-invite";

describe("validateBrandPatch", () => {
  test("accepts and trims a normal patch", () => {
    assert.deepEqual(
      validateBrandPatch({ displayName: "  VIP  ", coordinatorPhone: " +91 90000 00001 ", introTalkUrl: "https://x.example/t" }),
      { ok: true, value: { displayName: "VIP", coordinatorPhone: "+91 90000 00001", introTalkUrl: "https://x.example/t" } },
    );
  });
  test("an empty intro url clears it", () => {
    assert.deepEqual(validateBrandPatch({ introTalkUrl: "  " }), { ok: true, value: { introTalkUrl: null } });
  });
  test("rejects an empty display name, a non-https url and an invalid slug", () => {
    assert.equal(validateBrandPatch({ displayName: " " }).ok, false);
    assert.equal(validateBrandPatch({ introTalkUrl: "http://x.example" }).ok, false);
    assert.equal(validateBrandPatch({ introTalkUrl: "javascript:alert(1)" }).ok, false);
    assert.equal(validateBrandPatch({ slug: "Dashboard" }).ok, false);
  });
  test("rejects over-long text", () => {
    assert.equal(validateBrandPatch({ displayName: "x".repeat(121) }).ok, false);
    assert.equal(validateBrandPatch({ coordinatorPhone: "9".repeat(41) }).ok, false);
  });
});

describe("checkLogoFile", () => {
  test("accepts the four image types up to 1 MiB", () => {
    assert.deepEqual(checkLogoFile({ type: "image/png", size: 1024 }), { ok: true, ext: "png" });
    assert.deepEqual(checkLogoFile({ type: "image/svg+xml", size: 1024 * 1024 }), { ok: true, ext: "svg" });
  });
  test("rejects other types, empty and oversized files", () => {
    assert.equal(checkLogoFile({ type: "image/gif", size: 10 }).ok, false);
    assert.equal(checkLogoFile({ type: "image/png", size: 0 }).ok, false);
    assert.equal(checkLogoFile({ type: "image/png", size: 1024 * 1024 + 1 }).ok, false);
  });
});

describe("parseInviteSchool", () => {
  const good = {
    email: " Office@VIP.example ",
    password: "s3cret-pass",
    schoolName: " VIP International ",
    contactName: "Asha",
    contactPhone: "+91 90000 00001",
    slug: "vip-intl",
    parentPayment: "school_covers",
  };
  test("normalises a valid request", () => {
    const r = parseInviteSchool(good);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.email, "office@vip.example");
      assert.equal(r.value.schoolName, "VIP International");
      assert.equal(r.value.slug, "vip-intl");
      assert.equal(r.value.parentPayment, "school_covers");
    }
  });
  test("slug and payment mode are optional", () => {
    const r = parseInviteSchool({ ...good, slug: "", parentPayment: undefined });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.slug, null);
      assert.equal(r.value.parentPayment, "parent_pays");
    }
  });
  test("rejects bad input with a message", () => {
    for (const bad of [
      { ...good, email: "nope" },
      { ...good, password: "short" },
      { ...good, schoolName: " " },
      { ...good, slug: "admin" },
      { ...good, parentPayment: "free" },
      null,
    ]) {
      const r = parseInviteSchool(bad);
      assert.equal(r.ok, false);
      if (!r.ok) assert.ok(r.error.length > 0);
    }
  });
});

describe("schoolInviteEmail", () => {
  const mail = schoolInviteEmail({
    schoolName: "VIP International",
    email: "office@vip.example",
    password: "s3cret-pass",
    signInUrl: "https://school.example.com/",
    parentLinkUrl: "https://school.example.com/vip-intl",
  });
  test("carries the sign-in details and parent link", () => {
    for (const part of [mail.text, mail.html]) {
      assert.ok(part.includes("office@vip.example"));
      assert.ok(part.includes("s3cret-pass"));
      assert.ok(part.includes("https://school.example.com/"));
      assert.ok(part.includes("https://school.example.com/vip-intl"));
    }
    assert.ok(mail.subject.includes("VIP International"));
  });
  test("is white-label: never names Kaushalya or KDSP", () => {
    for (const part of [mail.subject, mail.text, mail.html]) {
      assert.doesNotMatch(part, /kaushalya|kdsp|kgkp/i);
    }
  });
  test("escapes the school name in html", () => {
    const m = schoolInviteEmail({ schoolName: "<b>x</b>", email: "a@b.c", password: "p", signInUrl: "u", parentLinkUrl: "v" });
    assert.ok(!m.html.includes("<b>x</b>"));
  });
});
