"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { AccountType, ParentPayment, SchoolStatus } from "@/lib/supabase/database.types";
import type { Brand } from "@/lib/branding";
import { getMyBrand } from "@/lib/data/school-brand";

/**
 * Who is signed in, app-wide.
 *
 * One provider at the root, one hook everywhere else. Pages never call
 * supabase.auth themselves — that's how you end up with five components
 * disagreeing about whether someone is logged in.
 */

/**
 * The signed-in account's own profile row — a parent or a school, the two
 * account_type values a profiles row can hold (staff never reach this
 * provider; they have their own session in lib/admin/auth.ts). `school`
 * is only present for a school account, carrying what the schools table
 * adds on top of the shared profiles fields.
 */
export interface AccountProfile {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  createdAt: string;
  accountType: AccountType;
  school: {
    name: string;
    contactName: string;
    contactPhone: string;
    city: string;
    status: SchoolStatus;
    parentPayment: ParentPayment;
  } | null;
  /** The franchise school this account lives under (own, or a member
   *  parent's school); null = KDSP. See lib/data/school-brand.ts. */
  brand: Brand | null;
}

interface AuthState {
  /** undefined while we're still finding out — distinct from "signed out". */
  user: User | null | undefined;
  profile: AccountProfile | null;
  loading: boolean;
  signUp: (input: SignUpInput) => Promise<{ error: string | null }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  /** Redirects to Google, then back to /auth/callback, which lands the
   *  browser on `next` (default /dashboard) once the session is set. */
  signInWithGoogle: (next?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  /** Sends a reset link to `email`. Always resolves without error, even for
   *  an email with no account — Supabase does this deliberately so a login
   *  screen can never be used to check who has an account here. */
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  /** Sets a new password for whoever the reset link's session belongs to —
   *  call after the /join/reset-password page has exchanged the link's code. */
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
}

export interface SignUpInput {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  /** Signing up through a school's link (school.<domain>/<slug>/join). */
  schoolSlug?: string;
  /** Where the confirmation email returns to (the school host for school parents). */
  emailRedirectTo?: string;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (id: string) => {
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, phone, email, created_at, account_type")
      .eq("id", id)
      .maybeSingle();

    if (!data) {
      setProfile(null);
      return;
    }

    const accountType = (data.account_type as AccountType) ?? "parent";

    // A school's own institutional details live in a second table (see
    // 0007_schools.sql) — one extra row-fetch, only for the account type
    // that has one, rather than an always-null join for every parent.
    let school: AccountProfile["school"] = null;
    if (accountType === "school") {
      const { data: schoolRow } = await supabase
        .from("schools")
        .select("school_name, contact_name, contact_phone, city, status, parent_payment")
        .eq("id", id)
        .maybeSingle();
      if (schoolRow) {
        school = {
          name: schoolRow.school_name,
          contactName: schoolRow.contact_name,
          contactPhone: schoolRow.contact_phone,
          city: schoolRow.city ?? "",
          status: schoolRow.status,
          parentPayment: schoolRow.parent_payment,
        };
      }
    }

    // Branding never blocks sign-in: a failed lookup shows the KDSP chrome.
    const brand = await getMyBrand(id, accountType).catch(() => null);

    setProfile({
      id: data.id as string,
      fullName: (data.full_name as string) ?? "",
      phone: (data.phone as string) ?? "",
      email: (data.email as string) ?? "",
      createdAt: data.created_at as string,
      accountType,
      school,
      brand,
    });
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setUser(null);
      setLoading(false);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      if (data.user) void loadProfile(data.user.id);
      setLoading(false);
    });

    // Keeps every tab in step — signing out in one signs out the rest.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      if (session?.user) void loadProfile(session.user.id);
      else setProfile(null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signUp = useCallback(async ({ fullName, phone, email, password, schoolSlug, emailRedirectTo }: SignUpInput) => {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Read by the on_auth_user_created trigger, which creates the profile
        // and the lead. Names must match what the SQL looks for.
        // school_slug only chooses which school; the server decides what
        // membership that grants (handle_new_user, 0037).
        data: { full_name: fullName, phone, ...(schoolSlug ? { school_slug: schoolSlug } : {}) },
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
      },
    });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const signInWithGoogle = useCallback(async (next?: string) => {
    const supabase = getSupabaseBrowserClient();
    const redirectTo = new URL("/auth/callback", window.location.origin);
    if (next) redirectTo.searchParams.set("next", next);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo.toString() },
    });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/join/reset-password`,
    });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) await loadProfile(user.id);
  }, [user, loadProfile]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      profile,
      loading,
      signUp,
      signIn,
      signInWithGoogle,
      signOut,
      refreshProfile,
      resetPassword,
      updatePassword,
    }),
    [
      user,
      profile,
      loading,
      signUp,
      signIn,
      signInWithGoogle,
      signOut,
      refreshProfile,
      resetPassword,
      updatePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth() used outside <AuthProvider>");
  return ctx;
}

/**
 * Supabase's auth errors are written for developers. These are the four a
 * parent can actually hit, rewritten for someone who is not one.
 */
function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("already registered") || m.includes("already been registered")) {
    return "There's already an account with this email. Try signing in instead.";
  }
  if (m.includes("invalid login credentials")) {
    return "That email and password don't match. Check them and try again.";
  }
  if (m.includes("password")) {
    return "Your password needs to be at least 6 characters.";
  }
  if (m.includes("email")) {
    return "That doesn't look like a valid email address.";
  }
  return message;
}
