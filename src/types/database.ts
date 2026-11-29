/**
 * Supabase database types for EquiRead.
 * Run `npx supabase gen types typescript --project-id <id>` to regenerate
 * once your project is linked.
 */

export type UserRole = "individual" | "administrator";
export type WcagVersion = "2.1" | "2.2";
export type ConformanceLevel = "A" | "AA" | "AAA";
export type ContentType =
  | "wcag_criterion"
  | "wcag_technique"
  | "regulatory_requirement"
  | "understanding"
  | "aria"
  | "general_guidance";
export type Jurisdiction = "international" | "us_federal" | "us_nyc" | "eu";
export type IngestionStatus = "pending" | "success" | "failed" | "skipped";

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
          created_by: string | null;
          auth0_sub: string | null;
          target_url: string | null;
          audit_type: string;
          findings: Json;
          is_private: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          created_by?: string | null;
          auth0_sub?: string | null;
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
          auth0_sub?: string | null;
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
      regulatory_sources: {
        Row: {
          id: string;
          name: string;
          base_url: string;
          jurisdiction: Jurisdiction;
          content_type: ContentType;
          verified: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          base_url: string;
          jurisdiction: Jurisdiction;
          content_type: ContentType;
          verified?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          verified?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      regulatory_documents: {
        Row: {
          id: string;
          source_id: string;
          url: string;
          title: string;
          raw_html: string | null;
          plain_text: string | null;
          sha256_checksum: string;
          verified: boolean;
          fetched_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          source_id: string;
          url: string;
          title: string;
          raw_html?: string | null;
          plain_text?: string | null;
          sha256_checksum: string;
          verified?: boolean;
          fetched_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          plain_text?: string | null;
          verified?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "regulatory_documents_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "regulatory_sources";
            referencedColumns: ["id"];
          }
        ];
      };
      wcag_criteria: {
        Row: {
          id: string;
          criterion_number: string;
          wcag_version: WcagVersion;
          conformance_level: ConformanceLevel;
          title: string;
          original_text: string;
          plain_language: string;
          official_source_url: string;
          section_anchor: string;
          document_id: string | null;
          verified: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          criterion_number: string;
          wcag_version: WcagVersion;
          conformance_level: ConformanceLevel;
          title: string;
          original_text: string;
          plain_language: string;
          official_source_url: string;
          section_anchor: string;
          document_id?: string | null;
          verified?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          plain_language?: string;
          verified?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wcag_criteria_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "regulatory_documents";
            referencedColumns: ["id"];
          }
        ];
      };
      wcag_techniques: {
        Row: {
          id: string;
          technique_id: string;
          title: string;
          technique_type: string;
          description: string;
          official_source_url: string;
          section_anchor: string | null;
          document_id: string | null;
          verified: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          technique_id: string;
          title: string;
          technique_type: string;
          description: string;
          official_source_url: string;
          section_anchor?: string | null;
          document_id?: string | null;
          verified?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          description?: string;
          verified?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      regulatory_requirements: {
        Row: {
          id: string;
          short_name: string;
          full_name: string;
          jurisdiction: Jurisdiction;
          effective_date: string | null;
          official_source_url: string;
          summary: string;
          plain_language: string;
          wcag_reference: WcagVersion | null;
          conformance_level: ConformanceLevel | null;
          document_id: string | null;
          verified: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          short_name: string;
          full_name: string;
          jurisdiction: Jurisdiction;
          effective_date?: string | null;
          official_source_url: string;
          summary: string;
          plain_language: string;
          wcag_reference?: WcagVersion | null;
          conformance_level?: ConformanceLevel | null;
          document_id?: string | null;
          verified?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          plain_language?: string;
          verified?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      knowledge_chunks: {
        Row: {
          id: string;
          document_id: string;
          content_type: ContentType;
          chunk_index: number;
          content: string;
          section_anchor: string | null;
          sha256_checksum: string;
          verified: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          content_type: ContentType;
          chunk_index?: number;
          content: string;
          section_anchor?: string | null;
          sha256_checksum: string;
          verified?: boolean;
          created_at?: string;
        };
        Update: {
          content?: string;
          verified?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "regulatory_documents";
            referencedColumns: ["id"];
          }
        ];
      };
      accessibility_rule_mappings: {
        Row: {
          id: string;
          axe_rule_id: string;
          wcag_criterion: string | null;
          wcag_version: WcagVersion | null;
          technique_ids: string[];
          plain_english: string;
          remediation_hint: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          axe_rule_id: string;
          wcag_criterion?: string | null;
          wcag_version?: WcagVersion | null;
          technique_ids?: string[];
          plain_english: string;
          remediation_hint: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          plain_english?: string;
          remediation_hint?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      knowledge_ingestion_logs: {
        Row: {
          id: string;
          source_id: string | null;
          url: string;
          status: IngestionStatus;
          documents_upserted: number;
          chunks_upserted: number;
          error_message: string | null;
          started_at: string;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          source_id?: string | null;
          url: string;
          status?: IngestionStatus;
          documents_upserted?: number;
          chunks_upserted?: number;
          error_message?: string | null;
          started_at?: string;
          completed_at?: string | null;
        };
        Update: {
          status?: IngestionStatus;
          documents_upserted?: number;
          chunks_upserted?: number;
          error_message?: string | null;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      ai_token_usage_logs: {
        Row: {
          id: string;
          provider: string;
          model_id: string;
          input_tokens: number;
          output_tokens: number;
          total_tokens: number;
          request_type: string;
          audit_id: string | null;
          fallback_reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          provider: string;
          model_id: string;
          input_tokens: number;
          output_tokens: number;
          total_tokens: number;
          request_type: string;
          audit_id?: string | null;
          fallback_reason?: string | null;
          created_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: {
      monthly_token_usage: {
        Row: {
          provider: string;
          model_id: string;
          month: string;
          total_tokens_used: number;
        };
        Relationships: [];
      };
    };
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
      wcag_version: WcagVersion;
      conformance_level: ConformanceLevel;
      content_type: ContentType;
      jurisdiction: Jurisdiction;
      ingestion_status: IngestionStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
