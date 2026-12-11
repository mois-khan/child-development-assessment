"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { checkLogoFile, logoUrl, type BrandPatch } from "@/lib/branding";
import { updateMyBrand, uploadLogo } from "@/lib/data/school-brand";
import { qrImageUrl } from "@/lib/qr";
import { schoolHostUrl } from "@/lib/school-host";
import { BrandMark } from "@/components/brand/BrandMark";
import { SchoolTabs, SuspendedNotice } from "@/components/school/SchoolTabs";
import { Button, Card, Footer, IconCheck, IconCopy, Section, Shell, TopBar } from "@/components/ui";

/**
 * A school's own brand: the name, logo and admissions coordinator its parents
 * see on every screen and report, plus the link it shares with them. The link
 * itself (slug) is set by the programme team — changing it would break links
 * already printed or shared.
 */
export default function SchoolBrandingPage() {
  const { profile, refreshProfile } = useAuth();
  const brand = profile?.brand ?? null;
  const suspended = profile?.school?.status === "suspended";

  const [form, setForm] = useState<Required<Omit<BrandPatch, "slug">>>({
    displayName: "",
    coordinatorName: "",
    coordinatorPhone: "",
    introTalkUrl: "",
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!brand) return;
    setForm({
      displayName: brand.displayName,
      coordinatorName: brand.coordinatorName,
      coordinatorPhone: brand.coordinatorPhone,
      introTalkUrl: brand.introTalkUrl ?? "",
    });
  }, [brand]);

  const parentLink = brand
    ? (schoolHostUrl(`/${brand.slug}`) ??
      (typeof window !== "undefined" ? `${window.location.origin}/s/${brand.slug}` : `/s/${brand.slug}`))
    : "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      await updateMyBrand(profile.id, form);
      await refreshProfile();
      setMessage({ ok: true, text: "Saved. New reports will use these details." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  }

  async function onLogo(file: File | undefined) {
    if (!file || !profile) return;
    const checked = checkLogoFile(file);
    if (!checked.ok) {
      setMessage({ ok: false, text: checked.error });
      return;
    }
    setUploading(true);
    setMessage(null);
    try {
      await uploadLogo(profile.id, file);
      await refreshProfile();
      setMessage({ ok: true, text: "Logo updated." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Upload failed." });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(parentLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <TopBar />
      <main className="pb-4">
        <SchoolTabs />
        {suspended && <SuspendedNotice />}
        <Section size="sm">
          <Shell width="wide">
            {!brand ? (
              <p className="text-ink-2">{suspended ? "" : "Loading…"}</p>
            ) : (
              <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
                <Card variant="clay" className="p-6 sm:p-8">
                  <h2>Your school&rsquo;s details</h2>
                  <p className="mt-2 text-sm text-ink-2">
                    Shown to your parents on every screen and on page 1, 2 and 6 of each report.
                    Reports already created keep the details they were made with.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-5">
                    <div className="flex h-20 min-w-32 items-center justify-center rounded-[var(--radius)] border border-line bg-white px-4">
                      {brand.logoPath ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logoUrl(brand.logoPath)!} alt={`${brand.displayName} logo`} className="max-h-16 max-w-48 object-contain" />
                      ) : (
                        <span className="text-sm text-ink-3">No logo yet</span>
                      )}
                    </div>
                    <div>
                      <input
                        ref={fileInput}
                        type="file"
                        accept="image/svg+xml,image/png,image/jpeg,image/webp"
                        className="sr-only"
                        id="logo"
                        disabled={uploading || suspended}
                        onChange={(e) => onLogo(e.target.files?.[0])}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={uploading || suspended}
                        onClick={() => fileInput.current?.click()}
                      >
                        {uploading ? "Uploading…" : brand.logoPath ? "Replace logo" : "Upload logo"}
                      </Button>
                      <p className="hint">SVG, PNG, JPEG or WebP, up to 1 MB. A wide logo prints best.</p>
                    </div>
                  </div>

                  <form onSubmit={save} className="mt-6 space-y-5" noValidate>
                    <TextField id="displayName" label="School name" value={form.displayName} onChange={set("displayName")} />
                    <div className="grid gap-5 sm:grid-cols-2">
                      <TextField id="coordinatorName" label="Admissions coordinator" value={form.coordinatorName} onChange={set("coordinatorName")} />
                      <TextField
                        id="coordinatorPhone"
                        label="Coordinator phone"
                        type="tel"
                        value={form.coordinatorPhone}
                        onChange={set("coordinatorPhone")}
                        hint="Printed on the report for admissions enquiries."
                      />
                    </div>
                    <TextField
                      id="introTalkUrl"
                      label="Introductory talk link"
                      type="url"
                      value={form.introTalkUrl ?? ""}
                      onChange={set("introTalkUrl")}
                      placeholder="https://youtube.com/…"
                      hint="The report's last page turns this into a QR code. Must start with https://."
                    />

                    {message && (
                      <p
                        role={message.ok ? "status" : "alert"}
                        className="rounded-[var(--radius-sm)] px-4 py-3 text-sm font-semibold"
                        style={
                          message.ok
                            ? { background: "var(--st-on-track-soft)", color: "var(--st-on-track)" }
                            : { background: "var(--st-consult-soft)", color: "var(--st-consult)" }
                        }
                      >
                        {message.text}
                      </p>
                    )}

                    <Button type="submit" disabled={saving || suspended}>
                      {saving ? "Saving…" : "Save details"}
                    </Button>
                  </form>
                </Card>

                <div className="space-y-6">
                  <Card variant="clay" className="p-6">
                    <h3>Parent sign-up link</h3>
                    <p className="mt-2 text-sm text-ink-2">
                      Parents who sign up here join your school and see your branding.
                    </p>
                    <p className="mt-4 break-all rounded-[var(--radius-sm)] bg-[var(--surface-2)] px-3 py-2 font-mono text-sm">
                      {parentLink}
                    </p>
                    <Button
                      className="mt-3"
                      size="sm"
                      variant="secondary"
                      iconLeft={copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                      onClick={copyLink}
                    >
                      {copied ? "Copied" : "Copy link"}
                    </Button>
                    <div className="mt-5 flex justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrImageUrl(parentLink, 320)}
                        alt="QR code for the parent sign-up link"
                        className="size-40 border border-line bg-white p-2"
                      />
                    </div>
                    <p className="hint text-center">Print this on notices and admission forms.</p>
                  </Card>

                  <Card variant="clay" className="p-6">
                    <h3>Preview</h3>
                    <div className="mt-4 flex h-16 items-center rounded-[var(--radius-sm)] border border-line bg-white px-4">
                      <BrandMark />
                    </div>
                  </Card>
                </div>
              </div>
            )}
          </Shell>
        </Section>
      </main>
      <Footer />
    </>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} type={type} className="field" value={value} onChange={onChange} placeholder={placeholder} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}
