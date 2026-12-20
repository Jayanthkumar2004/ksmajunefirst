import { NextResponse } from "next/server";
import { isCodeExecutionConfigured, isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    platform: "KS-MA-JUNE-FIRST",
    timestamp: new Date().toISOString(),
    services: {
      supabaseConfigured: isSupabaseConfigured(),
      codeExecutionConfigured: isCodeExecutionConfigured(),
    },
  });
}
