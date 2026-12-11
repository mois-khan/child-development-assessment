/**
 * Freeze every completed report that is not frozen yet (migration 0041).
 *
 *   npx tsx scripts/freeze-reports.ts            # dry run: lists what would be frozen
 *   npx tsx scripts/freeze-reports.ts --apply    # freezes them
 *
 * Freezing builds each report from today's scoring, CMS text and cards and
 * locks it. Run it right after the 0041 deploy so old reports are fixed at
 * the version families last saw, not at whatever the code is when someone
 * next opens them. Safe to re-run: frozen reports are skipped.
 */
import { createClient } from "@supabase/supabase-js";
import * as dotenv from "dotenv";
import { freezeReport } from "../lib/report-snapshot-server";

dotenv.config({ path: ".env.local" });

async function main() {
  const apply = process.argv.includes("--apply");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (.env.local).");
  const service = createClient(url, key, { auth: { persistSession: false } });

  const { data, error } = await service
    .from("assessments")
    .select("id")
    .eq("status", "complete")
    .is("report_snapshot" as never, null)
    .order("completed_at", { ascending: true });
  if (error) throw error;
  const ids = (data ?? []).map((r: { id: string }) => r.id);
  console.log(`${ids.length} completed report(s) not frozen yet.`);
  if (!apply) {
    console.log("Dry run — nothing written. Re-run with --apply to freeze them.");
    return;
  }

  let done = 0;
  const failed: string[] = [];
  for (const id of ids) {
    try {
      const out = await freezeReport(service, id);
      if (out.ok) done++;
      else failed.push(`${id} (${out.reason})`);
    } catch (e) {
      failed.push(`${id} (${(e as Error).message})`);
    }
  }
  console.log(`Frozen ${done} of ${ids.length}.`);
  if (failed.length) console.log("Not frozen:\n  " + failed.join("\n  "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
