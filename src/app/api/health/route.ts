import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase/client";

/**
 * GET /api/health
 * Returns Supabase connectivity status and basic metadata.
 * Does NOT require authentication.
 */
export async function GET() {
  try {
    // A lightweight query that exercises the connection without touching user data
    const { error } = await supabase.from("profiles").select("id").limit(1);

    if (error) {
      return NextResponse.json(
        { status: "error", message: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json({
      status: "ok",
      supabase: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", message: String(err) },
      { status: 503 }
    );
  }
}
