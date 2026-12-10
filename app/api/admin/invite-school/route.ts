import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { suggestSlug } from "@/lib/branding";
import { parseInviteSchool } from "@/lib/school-invite";
import { schoolHostUrl } from "@/lib/school-host";
import { sendSchoolInviteEmail } from "@/lib/email/school-invite";

/**
 * Onboards a franchise school: auth user (password set by the admin) +
 * school profile + schools row + public brand (school_brands, 0037), then
 * emails the credentials. Uses Supabase's admin "create user" API with
 * email_confirm: true, so the school can sign in immediately even if the
 * email never arrives — the response says whether it was sent, and the admin
 * UI shows the password to share by hand when it wasn't.
 *
 * handle_new_user() (0017) never grants school status from metadata; this
 * route creates the school rows itself with the service role, after removing
 * the parent profile/lead the trigger makes for every new user. If any step
 * after account creation fails, the auth user is deleted so no half-made
 * school is left behind.
 *
 * Only an admin with the "schools" page grant may call this.
 */
export async function POST(request: Request) {
  try {
    const parsed = parseInviteSchool(await request.json().catch(() => null));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const input = parsed.value;

    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } },
    );

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: hasAccess } = await supabase.rpc("has_page_access", { page: "schools" });
    if (!hasAccess) {
      return NextResponse.json({ error: "Forbidden: schools access required" }, { status: 403 });
    }

    const admin = getSupabaseServiceRoleClient();

    // Resolve the link before creating anything, so a clash fails cleanly.
    const { data: existing, error: slugsError } = await admin.from("school_brands").select("slug");
    if (slugsError) return NextResponse.json({ error: slugsError.message }, { status: 500 });
    const taken = new Set((existing ?? []).map((r) => r.slug as string));
    if (input.slug && taken.has(input.slug)) {
      return NextResponse.json({ error: `The link "${input.slug}" is already used by another school.` }, { status: 409 });
    }

    const created = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY!}`,
      },
      body: JSON.stringify({ email: input.email, password: input.password, email_confirm: true }),
    });
    if (!created.ok) {
      const err = await created.json().catch(() => ({}));
      return NextResponse.json({ error: err.msg || "Failed to create school account" }, { status: created.status });
    }
    const newUserId: string | undefined = (await created.json())?.id;
    if (!newUserId) {
      return NextResponse.json({ error: "Account created but returned no user id" }, { status: 500 });
    }

    const slug = input.slug ?? suggestSlug(input.schoolName, taken, newUserId);

    const rollback = async (message: string) => {
      await admin.auth.admin.deleteUser(newUserId).catch(() => {});
      return NextResponse.json({ error: message }, { status: 500 });
    };

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: newUserId,
        full_name: input.contactName,
        phone: input.contactPhone,
        email: input.email,
        account_type: "school",
      },
      { onConflict: "id" },
    );
    if (profileError) return rollback(`Setting up the school profile failed: ${profileError.message}`);

    // Undoes handle_new_user()'s default lead row — a school is never a lead.
    await admin.from("leads").delete().eq("profile_id", newUserId);

    const { error: schoolError } = await admin.from("schools").upsert(
      {
        id: newUserId,
        school_name: input.schoolName,
        contact_name: input.contactName,
        contact_phone: input.contactPhone,
        parent_payment: input.parentPayment,
        invited_at: new Date().toISOString(),
        invited_by: user.id,
      },
      { onConflict: "id" },
    );
    if (schoolError) return rollback(`Creating the school record failed: ${schoolError.message}`);

    const { error: brandError } = await admin.from("school_brands").insert({
      school_id: newUserId,
      slug,
      display_name: input.schoolName,
      coordinator_name: input.contactName,
      coordinator_phone: input.contactPhone,
    });
    if (brandError) {
      return rollback(
        brandError.code === "23505"
          ? `The link "${slug}" was just taken by another school — try again.`
          : `Creating the school's branding failed: ${brandError.message}`,
      );
    }

    const signInUrl = schoolHostUrl("/") ?? new URL("/join", request.url).toString();
    const parentLinkUrl = schoolHostUrl(`/${slug}`) ?? new URL(`/s/${slug}`, request.url).toString();
    const emailed = await sendSchoolInviteEmail(input.email, {
      schoolName: input.schoolName,
      email: input.email,
      password: input.password,
      signInUrl,
      parentLinkUrl,
    });

    return NextResponse.json({ success: true, slug, emailed });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
  }
}
