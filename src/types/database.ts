/**
 * Supabase database types for EquiRead.
 * Run `npx supabase gen types typescript --project-id <id>` to regenerate
 * once your project is linked.
 */

export type UserRole = "individual" | "administrator";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          auth0_sub: string;
          email: string | null;
          full_name: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          auth0_sub: string;
          email?: string | null;
          full_name?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          auth0_sub?: string;
          email?: string | null;
          full_name?: string | null;
          role?: UserRole;
          updated_at?: string;
        };
        Relationships: [];
      };
      accessibility_audits: {
        Row: {
          id: string;
          created_by: string;
          target_url: string | null;
          audit_type: string;
          findings: Json;
          is_private: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          created_by: string;
          target_url?: string | null;
          audit_type: string;
          findings?: Json;
          is_private?: boolean;
          created_at?: string;
        };
        Update: {
          target_url?: string | null;
          findings?: Json;
          is_private?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "accessibility_audits_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      documents: {
        Row: {
          id: string;
          created_by: string;
          file_name: string;
          storage_path: string;
          remediated: boolean;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          created_by: string;
          file_name: string;
          storage_path: string;
          remediated?: boolean;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          remediated?: boolean;
          metadata?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "documents_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      embeddings: {
        Row: {
          id: string;
          document_id: string;
          content: string;
          embedding: number[];
          created_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          content: string;
          embedding: number[];
          created_at?: string;
        };
        Update: {
          content?: string;
          embedding?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "embeddings_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      match_documents: {
        Args: {
          query_embedding: number[];
          match_threshold: number;
          match_count: number;
        };
        Returns: {
          id: string;
          document_id: string;
          content: string;
          similarity: number;
        }[];
      };
    };
    Enums: {
      user_role: UserRole;
    };
    CompositeTypes: Record<string, never>;
  };
};
