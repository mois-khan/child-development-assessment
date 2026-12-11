import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { brandFromRow, isValidSlug, type Brand } from "@/lib/branding";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { Database } from "@/lib/supabase/database.types";

/**
 * The public brand behind a school link, readable by anyone (RLS on
 * school_brands exposes active rows only — see 0037). Shared by the browser
 * data layer and the server layout that renders school.<domain>/<slug>.
 */
export const BRAND_COLUMNS =
  "school_id, slug, display_name, logo_path, coordinator_name, coordinator_phone, intro_talk_url";

export async function fetchBrandBySlug(client: SupabaseClient<Database>, slug: string): Promise<Brand | null> {
  if (!isValidSlug(slug)) return null;
  const { data, error } = await client
    .from("school_brands")
    .select(BRAND_COLUMNS)
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`Failed to load school: ${error.message}`);
  return data ? brandFromRow(data) : null;
}

/**
 * Server-side lookup with the anon key and no session: the landing page is
 * public, so it must see exactly what a signed-out visitor sees.
 */
export async function getPublicBrand(slug: string): Promise<Brand | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return fetchBrandBySlug(client, slug);
}
