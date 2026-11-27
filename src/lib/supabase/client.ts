import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/**
 * Browser-safe Supabase client using the publishable key.
 * Safe to use in Client Components and Server Components that only need
 * Row-Level Security — the publishable key never grants admin access.
 */
export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey);
