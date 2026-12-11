/**
 * Database types, mirroring supabase/migrations/0001 through 0008.
 *
 * Hand-written rather than generated: `supabase gen types` runs through the
 * management API, which is currently refusing requests for this org. Keep
 * this file in step with the migrations by hand until that's restored, then
 * regenerate and delete this note.
 */

export type LeadStatus =
  | "new"
  | "contacted"
  | "interested"
  | "follow_up"
  | "converted"
  | "not_interested"
  | "lost";

export type InteractionChannel =
  | "phone"
  | "whatsapp"
  | "email"
  | "sms"
  | "in_person"
  | "other";

export type InteractionOutcome =
  | "interested"
  | "not_interested"
  | "call_back"
  | "info_requested"
  | "payment_discussion"
  | "assessment_discussion"
  | "converted"
  | "no_response"
  | "other";

export type AssessmentStatus = "in_progress" | "complete";
export type PaymentStatus = "created" | "paid" | "failed" | "cancelled";
/** Updated in 0002: added admin, manager; removed content_editor. */
export type AdminRole = "super_admin" | "admin" | "manager" | "sales";
export type ChildGender = "girl" | "boy" | "other";
export type MilestoneVideoDomain =
  | "vision" | "auditory" | "tactile" | "mobility" | "language" | "hand";
export type ItemBankKind = "yesno" | "choice" | "count" | "percent" | "text";
export type ItemBankSource = "ACE" | "AUTHORED";
export type AccountType = "parent" | "school";
export type SchoolStatus = "active" | "suspended";
export type ParentPayment = "parent_pays" | "school_covers";
export type MembershipStatus = "pending" | "approved" | "removed";
/** assessments.brand as stored (snake_case); see lib/branding.ts snapshotFromRow. */
export interface BrandSnapshotRow {
  display_name: string;
  logo_path: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  intro_talk_url: string | null;
}
/** Which business a row belongs to. Mirrors public.account_channel() in
 *  0016 — a family that came through the sales funnel, or a student on a
 *  school roster that never entered it. */
export type Channel = "direct" | "school";
/** Real money versus a coupon redemption, which is also a payments row but
 *  at amount_paise = 0 (see app/api/payments/coupon). */
export type PaymentKind = "cash" | "coupon";
export type NotificationType = "report_ready" | "reminder" | "broadcast";


export interface Database {
  public: {
    Tables: {
      admin_users: {
        Row: { id: string; email: string; role: AdminRole; created_at: string };
        Insert: { id: string; email: string; role?: AdminRole; created_at?: string };
        Update: { email?: string; role?: AdminRole };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string;
          phone: string;
          email: string;
          account_type: AccountType;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          phone?: string;
          email?: string;
          account_type?: AccountType;
        };
        Update: { full_name?: string; phone?: string; email?: string };
        Relationships: [];
      };
      schools: {
        Row: {
          id: string;
          school_name: string;
          contact_name: string;
          contact_phone: string;
          address: string;
          city: string;
          status: SchoolStatus;
          parent_payment: ParentPayment;
          invited_at: string | null;
          invited_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          school_name: string;
          contact_name?: string;
          contact_phone?: string;
          address?: string;
          city?: string;
          status?: SchoolStatus;
          parent_payment?: ParentPayment;
          invited_at?: string | null;
          invited_by?: string | null;
        };
        Update: {
          school_name?: string;
          contact_name?: string;
          contact_phone?: string;
          address?: string;
          city?: string;
          // Admin-only (guarded by trigger in 0037)
          status?: SchoolStatus;
          parent_payment?: ParentPayment;
        };
        Relationships: [];
      };
      school_brands: {
        Row: {
          school_id: string;
          slug: string;
          is_active: boolean;
          display_name: string;
          logo_path: string | null;
          coordinator_name: string;
          coordinator_phone: string;
          intro_talk_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          school_id: string;
          slug: string;
          is_active?: boolean;
          display_name: string;
          logo_path?: string | null;
          coordinator_name?: string;
          coordinator_phone?: string;
          intro_talk_url?: string | null;
        };
        Update: {
          // slug is admin-only (guarded by trigger in 0037)
          slug?: string;
          display_name?: string;
          logo_path?: string | null;
          coordinator_name?: string;
          coordinator_phone?: string;
          intro_talk_url?: string | null;
        };
        Relationships: [];
      };
      school_memberships: {
        Row: {
          profile_id: string;
          school_id: string;
          status: MembershipStatus;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
        };
        // Written only by handle_new_user() / decide_membership().
        Insert: never;
        Update: never;
        Relationships: [];
      };
      leads: {
        Row: {
          id: string;
          profile_id: string;
          status: LeadStatus;
          source: string;
          assigned_to: string | null;
          next_follow_up_at: string | null;
          last_interaction_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          profile_id: string;
          status?: LeadStatus;
          source?: string;
          assigned_to?: string | null;
        };
        Update: {
          status?: LeadStatus;
          assigned_to?: string | null;
          next_follow_up_at?: string | null;
        };
        Relationships: [];
      };
      children: {
        Row: {
          id: string;
          profile_id: string;
          name: string;
          dob: string;
          gender: ChildGender;
          gestational_weeks: number | null;
          city: string | null;
          parent_name: string | null;
          parent_email: string | null;
          parent_phone: string | null;
          photo_url: string | null;
          reference: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          profile_id: string;
          name: string;
          dob: string;
          gender?: ChildGender;
          gestational_weeks?: number | null;
          city?: string | null;
          parent_name?: string | null;
          parent_email?: string | null;
          parent_phone?: string | null;
          photo_url?: string | null;
          reference?: string | null;
        };
        Update: {
          name?: string;
          dob?: string;
          gender?: ChildGender;
          gestational_weeks?: number | null;
          city?: string | null;
          parent_name?: string | null;
          parent_email?: string | null;
          parent_phone?: string | null;
          photo_url?: string | null;
          reference?: string | null;
        };
        Relationships: [];
      };
      assessments: {
        Row: {
          id: string;
          child_id: string;
          assessed_on: string;
          start_stage: string;
          stages_by_domain: Record<string, string[]>;
          details: Record<string, string>;
          status: AssessmentStatus;
          bank_version: string;
          share_token: string;
          created_at: string;
          completed_at: string | null;
          // Stamped by trigger at insert (0037); never client-writable.
          school_id: string | null;
          brand: BrandSnapshotRow | null;
          // Set by the payment gate (0039): free assessments never use a paid credit.
          covered_by_school: boolean;
        };
        Insert: {
          child_id: string;
          assessed_on?: string;
          start_stage: string;
          stages_by_domain?: Record<string, string[]>;
          details?: Record<string, string>;
          status?: AssessmentStatus;
          bank_version?: string;
        };
        Update: {
          stages_by_domain?: Record<string, string[]>;
          details?: Record<string, string>;
          status?: AssessmentStatus;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      responses: {
        Row: {
          assessment_id: string;
          item_id: string;
          value: number;
          answered_at: string;
        };
        Insert: {
          assessment_id: string;
          item_id: string;
          value: number;
        };
        Update: { value?: number };
        Relationships: [];
      };
      interactions: {
        Row: {
          id: string;
          lead_id: string;
          occurred_at: string;
          channel: InteractionChannel;
          outcome: InteractionOutcome;
          remarks: string;
          next_follow_up_at: string | null;
          logged_by: string | null;
          created_at: string;
        };
        Insert: {
          lead_id: string;
          occurred_at?: string;
          channel?: InteractionChannel;
          outcome: InteractionOutcome;
          remarks?: string;
          next_follow_up_at?: string | null;
          logged_by?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          profile_id: string;
          child_id: string | null;
          razorpay_order_id: string;
          razorpay_payment_id: string | null;
          razorpay_signature: string | null;
          amount_paise: number;
          currency: string;
          status: PaymentStatus;
          notes: Record<string, unknown>;
          created_at: string;
          paid_at: string | null;
        };
        Insert: {
          profile_id: string;
          child_id?: string | null;
          razorpay_order_id: string;
          amount_paise: number;
          currency?: string;
          status?: PaymentStatus;
          notes?: Record<string, unknown>;
          paid_at?: string | null;
        };
        Update: {
          razorpay_payment_id?: string | null;
          razorpay_signature?: string | null;
          status?: PaymentStatus;
          paid_at?: string | null;
        };
        Relationships: [];
      };
      milestone_videos: {
        Row: {
          id: string;
          stage_id: string;
          domain: MilestoneVideoDomain;
          title: string;
          description: string;
          thumbnail_url: string;
          redirect_url: string;
          sort_order: number;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          stage_id: string;
          domain: MilestoneVideoDomain;
          title: string;
          description?: string;
          thumbnail_url?: string;
          redirect_url: string;
          sort_order?: number;
          is_active?: boolean;
          created_by?: string | null;
        };
        Update: {
          stage_id?: string;
          domain?: MilestoneVideoDomain;
          title?: string;
          description?: string;
          thumbnail_url?: string;
          redirect_url?: string;
          sort_order?: number;
          is_active?: boolean;
        };
        Relationships: [];
      };
      course_recommendations: {
        Row: {
          id: string;
          stage_id: string;
          title: string;
          subtitle: string;
          description: string;
          thumbnail_url: string;
          redirect_url: string;
          age_label: string;
          sort_order: number;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          stage_id: string;
          title: string;
          subtitle?: string;
          description?: string;
          thumbnail_url?: string;
          redirect_url: string;
          age_label?: string;
          sort_order?: number;
          is_active?: boolean;
          created_by?: string | null;
        };
        Update: {
          stage_id?: string;
          title?: string;
          subtitle?: string;
          description?: string;
          thumbnail_url?: string;
          redirect_url?: string;
          age_label?: string;
          sort_order?: number;
          is_active?: boolean;
        };
        Relationships: [];
      };
      admin_pages: {
        Row: {
          id: string;
          label: string;
          description: string;
          sort_order: number;
        };
        Insert: {
          id: string;
          label: string;
          description?: string;
          sort_order?: number;
        };
        Update: {
          label?: string;
          description?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      admin_page_access: {
        Row: {
          admin_user_id: string;
          page_id: string;
          granted_at: string;
          granted_by: string | null;
        };
        Insert: {
          admin_user_id: string;
          page_id: string;
          granted_by?: string | null;
        };
        Update: {
          granted_by?: string | null;
        };
        Relationships: [];
      };
      item_overrides: {
        Row: {
          id: string;
          domain: MilestoneVideoDomain;
          stage_id: string;
          text: string;
          how: string;
          kind: ItemBankKind;
          source: ItemBankSource;
          invert: boolean;
          min_age_months: number | null;
          choices: string[] | null;
          unit: string | null;
          deleted: boolean;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          domain: MilestoneVideoDomain;
          stage_id: string;
          text?: string;
          how?: string;
          kind?: ItemBankKind;
          source?: ItemBankSource;
          invert?: boolean;
          min_age_months?: number | null;
          choices?: string[] | null;
          unit?: string | null;
          deleted?: boolean;
          updated_by?: string | null;
        };
        Update: {
          domain?: MilestoneVideoDomain;
          stage_id?: string;
          text?: string;
          how?: string;
          kind?: ItemBankKind;
          source?: ItemBankSource;
          invert?: boolean;
          min_age_months?: number | null;
          choices?: string[] | null;
          unit?: string | null;
          deleted?: boolean;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          type: NotificationType;
          title: string;
          body: string;
          url: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          type: NotificationType;
          title: string;
          body?: string;
          url?: string | null;
        };
        Update: { read_at?: string | null };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth_key: string;
          user_agent: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth_key: string;
          user_agent?: string;
        };
        Update: never;
        Relationships: [];
      };
      analytics_events: {
        Row: {
          id: string;
          profile_id: string | null;
          child_id: string | null;
          assessment_id: string | null;
          name: string;
          props: Record<string, unknown>;
          occurred_at: string;
        };
        Insert: {
          profile_id: string;
          child_id?: string | null;
          assessment_id?: string | null;
          name: string;
          props?: Record<string, unknown>;
          occurred_at?: string;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      analytics_leads: {
        Relationships: [];
        Row: {
          id: string;
          profile_id: string;
          channel: Channel;
          status: LeadStatus;
          source: string;
          assigned_to: string | null;
          next_follow_up_at: string | null;
          last_interaction_at: string | null;
          first_interaction_at: string | null;
          interaction_count: number;
          created_at: string;
        };
      };
      analytics_schools: {
        Relationships: [];
        Row: { id: string; city: string; created_at: string };
      };
      analytics_children: {
        Relationships: [];
        Row: {
          id: string;
          profile_id: string;
          channel: Channel;
          school_id: string | null;
          age_months_at_signup: number;
          gender: ChildGender;
          city: string | null;
          created_at: string;
        };
      };
      analytics_assessments: {
        Relationships: [];
        Row: {
          id: string;
          child_id: string;
          profile_id: string;
          channel: Channel;
          status: AssessmentStatus;
          start_stage: string;
          stages_by_domain: Record<string, string[]>;
          bank_version: string;
          created_at: string;
          completed_at: string | null;
          last_answered_at: string | null;
          answered_count: number;
        };
      };
      analytics_payments: {
        Relationships: [];
        Row: {
          id: string;
          profile_id: string;
          child_id: string | null;
          channel: Channel;
          amount_paise: number;
          status: PaymentStatus;
          kind: PaymentKind;
          method: string | null;
          created_at: string;
          paid_at: string | null;
        };
      };
    };
    Functions: {
      is_admin: { Args: Record<never, never>; Returns: boolean };
      is_school: { Args: Record<never, never>; Returns: boolean };
      has_page_access: { Args: { page: string }; Returns: boolean };
      can_read_analytics: { Args: Record<never, never>; Returns: boolean };
      account_channel: { Args: { p_profile_id: string }; Returns: Channel };
      decide_membership: {
        Args: { p_profile_id: string; p_status: "approved" | "removed" };
        Returns: undefined;
      };
      /** 0039: 'covered' (free), 'credit' (a paid payment is unused) or 'pay'. */
      assessment_access: {
        Args: { p_child_id: string };
        Returns: "covered" | "credit" | "pay";
      };
      /** 0040: who owns the child on this report — account type and their mobile/email. */
      report_contact: {
        Args: { p_assessment_id: string };
        Returns: { account_type: string; phone: string; email: string }[];
      };
      my_school_members: {
        Args: Record<never, never>;
        Returns: {
          profile_id: string;
          full_name: string;
          email: string;
          phone: string;
          status: MembershipStatus;
          joined_at: string;
          children_count: number;
          completed_assessments: number;
        }[];
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
}
