"use client";

import { useEffect, useRef, useState } from "react";
import { checkLogoFile, logoUrl, type Brand } from "@/lib/branding";
import {
  adminGetBrand,
  adminUpdateBrand,
  setParentPayment,
  setSchoolStatus,
  uploadLogo,
} from "@/lib/data/school-brand";
import type { AdminSchool } from "@/lib/data/schools";
import { schoolHostUrl } from "@/lib/school-host";
import { Badge, Button, Card, useConfirm } from "@/components/ui";

type BrandForm = {
  slug: string;
  displayName: string;
  coordinatorName: string;
  coordinatorPhone: string;
  introTalkUrl: string;
};

/**
 * The franchise side of one school, for admins: its public brand (slug
 * included, which only admins may change), who pays for its parents, and
 * suspension. Every call goes through RLS — this is the "schools" page grant
 * at work, not a service-role shortcut.
 */
export function SchoolFranchisePanel({
  school,
  onChanged,
  onError,
}: {
  school: AdminSchool;
  onChanged: () => void;
  onError: (message: string) => void;
}) {
  const [brand, setBrand] = useState<(Brand & { isActive: boolean }) | null | undefined>(undefined);
  const [form, setForm] = useState<BrandForm | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () =>
    adminGetBrand(school.id)
      .then((b) => {
        setBrand(b);
        if (b) {
          setForm({
            slug: b.slug,
            displayName: b.displayName,
            coordinatorName: b.coordinatorName,
            coordinatorPhone: b.coordinatorPhone,
            introTalkUrl: b.introTalkUrl ?? "",
          });
        }
      })
      .catch((err: Error) => onError(err.message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [school.id]);

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setSaved(false);
    try {
      await action();
      await load();
      onChanged();
      if (key === "brand") setSaved(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const { confirm, dialog } = useConfirm();

  async function saveBrand(e: React.FormEvent) {
    e.preventDefault();
    if (!brand || !form) return;
    if (
      form.slug !== brand.slug &&
      !(await confirm({
        title: "Change the school's link?",
        description: `/${brand.slug} becomes /${form.slug}. Links and QR codes already printed or shared with parents will stop working.`,
        confirmLabel: "Change link",
      }))
    ) {
      return;
    }
    const patch = form.slug === brand.slug ? { ...form, slug: undefined } : form;
    run("brand", () => adminUpdateBrand(school.id, patch));
  }

  function onLogo(file: File | undefined) {
    if (!file) return;
    const checked = checkLogoFile(file);
    if (!checked.ok) return onError(checked.error);
    run("logo", () => uploadLogo(school.id, file)).finally(() => {
      if (fileInput.current) fileInput.current.value = "";
    });
  }

  async function toggleStatus() {
    const suspend = school.status === "active";
    const ok = await confirm(
      suspend
        ? {
            title: `Suspend ${school.schoolName}?`,
            description: "The school is locked out, its link stops working, and its parents' new reports are unbranded. Existing reports keep their branding.",
            confirmLabel: "Suspend school",
          }
        : { title: `Reactivate ${school.schoolName}?`, confirmLabel: "Reactivate", tone: "neutral" },
    );
    if (!ok) return;
    run("status", () => setSchoolStatus(school.id, suspend ? "suspended" : "active"));
  }

  if (brand === undefined) return <p className="text-sm text-ink-3">Loading branding…</p>;
  if (brand === null || !form) {
    return (
      <Card className="!p-6">
        <p className="text-sm text-ink-3">This school has no branding row. Apply migration 0037, which creates one for every school.</p>
      </Card>
    );
  }

  const parentLink = schoolHostUrl(`/${brand.slug}`) ?? `/s/${brand.slug}`;
  const field = (key: keyof BrandForm) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => (f ? { ...f, [key]: key === "slug" ? e.target.value.toLowerCase() : e.target.value } : f)),
    className: "w-full rounded-md border border-line bg-surface px-3 py-2 text-sm",
    disabled: busy !== null,
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      {dialog}
      <Card variant="clay" className="!p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Branding</h2>
          <a href={parentLink} target="_blank" rel="noreferrer" className="font-mono text-xs text-accent hover:underline">
            {parentLink}
          </a>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4">
          <div className="flex h-16 min-w-28 items-center justify-center rounded-md border border-line bg-white px-3">
            {brand.logoPath ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl(brand.logoPath)!} alt={`${brand.displayName} logo`} className="max-h-12 max-w-40 object-contain" />
            ) : (
              <span className="text-xs text-ink-3">No logo</span>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/svg+xml,image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => onLogo(e.target.files?.[0])}
          />
          <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
            {busy === "logo" ? "Uploading…" : brand.logoPath ? "Replace logo" : "Upload logo"}
          </Button>
        </div>

        <form onSubmit={saveBrand} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-ink-2">
            Display name
            <input {...field("displayName")} />
          </label>
          <label className="text-sm font-semibold text-ink-2">
            Link (slug)
            <input {...field("slug")} />
            {form.slug !== brand.slug && (
              <span className="mt-1 block text-xs font-semibold text-[var(--st-consult)]">
                Printed and shared links will stop working.
              </span>
            )}
          </label>
          <label className="text-sm font-semibold text-ink-2">
            Admissions coordinator
            <input {...field("coordinatorName")} />
          </label>
          <label className="text-sm font-semibold text-ink-2">
            Coordinator phone
            <input type="tel" {...field("coordinatorPhone")} />
          </label>
          <label className="text-sm font-semibold text-ink-2 sm:col-span-2">
            Introductory talk link (https)
            <input type="url" {...field("introTalkUrl")} />
          </label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy !== null}>
              {busy === "brand" ? "Saving…" : "Save branding"}
            </Button>
            {saved && <span className="text-sm font-semibold text-[var(--st-on-track)]">Saved</span>}
          </div>
        </form>
      </Card>

      <div className="space-y-6">
        <Card variant="clay" className="!p-6">
          <h2 className="text-lg font-bold">Parents&rsquo; assessments</h2>
          <div className="mt-3 space-y-2 text-sm">
            {([
              ["parent_pays", "Parents pay"],
              ["school_covers", "School covers"],
            ] as const).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`payment-${school.id}`}
                  checked={school.parentPayment === value}
                  disabled={busy !== null}
                  onChange={async () => {
                    // 0039 moves parents who joined while parents paid back to
                    // "pending": the school then approves the ones it will pay for.
                    if (
                      value === "school_covers" &&
                      school.memberCount > 0 &&
                      !(await confirm({
                        title: "Let the school cover payment?",
                        description: `The school will pay for parents it approves. The ${school.memberCount} parent(s) who joined while parents paid will wait for the school's approval.`,
                        confirmLabel: "Continue",
                        tone: "neutral",
                      }))
                    ) return;
                    run("payment", () => setParentPayment(school.id, value));
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-3">
            {school.memberCount} parents · {school.assessmentCount} reports under this school.
          </p>
        </Card>

        <Card variant="clay" className="!p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Status</h2>
            <Badge tone={school.status === "active" ? "success" : "danger"}>
              {school.status === "active" ? "Active" : "Suspended"}
            </Badge>
          </div>
          <Button
            className="mt-4"
            size="sm"
            variant={school.status === "active" ? "ghost" : "primary"}
            disabled={busy !== null}
            onClick={toggleStatus}
          >
            {busy === "status" ? "Updating…" : school.status === "active" ? "Suspend school" : "Reactivate school"}
          </Button>
        </Card>
      </div>
    </div>
  );
}
