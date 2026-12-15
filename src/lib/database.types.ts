import type { CheckinRow, ScanResult } from "./door";
import type {
  EventRow,
  TierRow,
  PublicTicket,
  TicketRow,
  HoodieOrderRow,
  HoodieProduct,
} from "./ticketing";

type RosterCandidate = {
  id: number;
  first_name: string;
  last_name: string;
  class_track: string;
  score: number;
};
type RosterIdentity = {
  _first_name: string | null;
  _last_name: string | null;
  _class_track: string | null;
};
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Platform = {
  public: {
    Tables: {
      ticket_tiers: { Row: TierRow; Insert: Omit<TierRow, "id">; Update: Partial<TierRow> };
      events: {
        Row: EventRow;
        Insert: Omit<EventRow, "id" | "published">;
        Update: Partial<EventRow>;
      };
      tickets: { Row: TicketRow; Update: Partial<TicketRow> };
      hoodie_orders: {
        Row: HoodieOrderRow;
        Insert: Omit<HoodieOrderRow, "id" | "created_at" | "status">;
        Update: Partial<HoodieOrderRow>;
      };
      hoodie_products: {
        Row: HoodieProduct;
        Insert: Pick<HoodieProduct, "name" | "price_cents" | "colors" | "nickname_max">;
        Update: Partial<HoodieProduct>;
      };
      forum_posts: {
        Row: {
          id: string;
          author: string | null;
          track: string | null;
          anonymous: boolean;
          content: string;
          comments: number;
          created_at: string;
        };
        Insert: {
          author: string;
          track: string;
          anonymous: boolean;
          content: string;
          comments: number;
        };
      };
      resources: {
        Row: {
          id: string;
          name: string;
          track: string;
          subject: string;
          uploaded_by: string;
          url: string;
          created_at: string;
        };
        Insert: { name: string; track: string; subject: string; uploaded_by: string; url: string };
      };
      polls: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          public_results: boolean;
          is_closed: boolean;
          closed_at: string | null;
          created_at: string;
        };
        Insert: { title: string; description: string; public_results: boolean };
      };
      wellbeing_stats: { Row: { week_start: string; avg_score: number } };
      form_submissions: {
        Row: {
          id: string;
          form_id: string;
          user_id: string | null;
          answers: Json;
          created_at: string;
        };
        Insert: { form_id: string; user_id: string | null; answers?: Json };
      };
      forms: {
        Row: {
          id: string;
          slug: string;
          title: string;
          description: string | null;
          schema: Json;
          is_open: boolean;
        };
      };
      poll_responses: {
        Row: {
          id: string;
          poll_id: string;
          option_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          option_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: { option_id?: string };
      };
      poll_options: {
        Row: { id: string; poll_id: string; label: string };
        Insert: { id?: string; poll_id: string; label: string };
        Update: { label?: string };
      };
      profiles: {
        Row: {
          id: string;
          email: string | null;
          first_name: string | null;
          last_name: string | null;
          class_track: string | null;
          age: number | null;
          onboarded: boolean;
          status: "pending" | "approved" | "rejected";
          adhesion_status: boolean;
          created_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          first_name?: string | null;
          last_name?: string | null;
          class_track?: string | null;
          age?: number | null;
          onboarded?: boolean;
          status?: "pending" | "approved" | "rejected";
          adhesion_status?: boolean;
          created_at?: string;
        };
        Update: {
          first_name?: string | null;
          last_name?: string | null;
          class_track?: string | null;
          age?: number | null;
          onboarded?: boolean;
          status?: "pending" | "approved" | "rejected";
          adhesion_status?: boolean;
        };
      };
      wellbeing_entries: {
        Insert: { user_id: string; week_start: string; score: number };
        Row: { id: string; user_id: string; week_start: string; score: number; created_at: string };
      };
      poll_results: {
        Row: { poll_id: string; option_id: string; label: string; response_count: number };
      };
    };
  };
};

// Keep the partial schema compatible with Supabase's GenericTable shape.
// Unmodelled write operations stay unavailable to typed callers.
type Tables = Platform["public"]["Tables"];
export type Database = {
  public: {
    Tables: {
      [K in keyof Tables]: {
        Row: Tables[K]["Row"];
        Insert: Tables[K] extends { Insert: infer I } ? I : never;
        Update: Tables[K] extends { Update: infer U } ? U : never;
        Relationships: K extends "poll_options"
          ? [
              {
                foreignKeyName: "poll_options_poll_id_fkey";
                columns: ["poll_id"];
                referencedRelation: "polls";
                referencedColumns: ["id"];
              },
            ]
          : K extends "wellbeing_entries"
            ? [
                {
                  foreignKeyName: "wellbeing_entries_user_id_fkey";
                  columns: ["user_id"];
                  referencedRelation: "profiles";
                  referencedColumns: ["id"];
                },
              ]
            : K extends "tickets"
              ? [
                  {
                    foreignKeyName: "tickets_event_id_fkey";
                    columns: ["event_id"];
                    referencedRelation: "events";
                    referencedColumns: ["id"];
                  },
                  {
                    foreignKeyName: "tickets_tier_id_fkey";
                    columns: ["tier_id"];
                    referencedRelation: "ticket_tiers";
                    referencedColumns: ["id"];
                  },
                ]
              : K extends "hoodie_orders"
                ? [
                    {
                      foreignKeyName: "hoodie_orders_product_id_fkey";
                      columns: ["product_id"];
                      referencedRelation: "hoodie_products";
                      referencedColumns: ["id"];
                    },
                  ]
                : [];
      };
    };
    Views: { poll_results: { Row: Tables["poll_results"]["Row"]; Relationships: [] } };
    Functions: {
      ticket_static_qr: { Args: { _ticket: string }; Returns: string };
      public_ticket_by_token: { Args: { _token: string }; Returns: PublicTicket | null };
      reserve_ticket: { Args: { _tier: string; _payment_method?: "online" }; Returns: string };
      tier_counts: {
        Args: Record<never, never>;
        Returns: { tier_id: string; event_id: string; taken: number }[];
      };
      admin_roster_candidates: {
        Args: { _profile: string };
        Returns: (RosterCandidate & { taken: boolean })[];
      };
      admin_link_roster: { Args: { _profile: string; _roster: number }; Returns: unknown };
      my_roster_candidates: { Args: RosterIdentity; Returns: RosterCandidate[] };
      claim_roster_candidate: {
        Args: RosterIdentity & { _roster_id: number };
        Returns: { adhesion_status?: boolean };
      };
      admin_list_roster: { Args: Record<never, never>; Returns: RosterEntry[] };
      admin_roster_demographics: {
        Args: Record<never, never>;
        Returns: { id: number; age: number | null; gender: string | null }[];
      };
      admin_roster_links: {
        Args: Record<never, never>;
        Returns: {
          roster_id: number;
          profile_id: string;
          first_name: string;
          last_name: string;
          class_track: string;
        }[];
      };
      admin_apply_adherents: {
        Args: { _roster_ids: number[]; _profile_ids: string[]; _replace: boolean };
        Returns: { roster_updated: number };
      };
      admin_upsert_roster_adherent: {
        Args: { _first_name: string; _last_name: string; _class_track: string; _adherent: boolean };
        Returns: number;
      };
      admin_create_cash_ticket: {
        Args: {
          _event: string;
          _tier: string;
          _user_id: string | null;
          _first_name: string | null;
          _last_name: string | null;
          _email: string | null;
          _class_track: string | null;
          _age: number | null;
          _adherent: boolean | null;
          _free: boolean;
          _message: string | null;
        };
        Returns: string;
      };
      public_stats: { Args: Record<never, never>; Returns: import("./stats").PublicStats };
      admin_revenue_summary: {
        Args: Record<never, never>;
        Returns: import("../hooks/use-bde-data").AdminRevenueSummary;
      };
      scan_ticket: { Args: { _token: string }; Returns: ScanResult };
      manual_check_in_ticket: { Args: { _ticket: string }; Returns: ScanResult };
      admin_event_checkins: { Args: { _event: string }; Returns: CheckinRow[] };
      has_role: { Args: { _user_id: string; _role: string }; Returns: boolean };
      claim_student_roster_status: {
        Args: { _first_name: string; _last_name: string; _class_track: string | null };
        Returns: { matched: boolean; class_track?: string; adhesion_status?: boolean };
      };
    };
  };
};

export type RosterEntry = {
  id: number;
  age?: number | null;
  gender?: string | null;
  class_track: string;
  first_name: string;
  last_name: string;
  norm_first_name: string;
  norm_last_name: string;
  adhesion_status: boolean;
};
