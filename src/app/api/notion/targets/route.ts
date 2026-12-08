import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/config";
import { searchAccessibleTargets } from "@/lib/notion-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = loadConfig();
  const result = await searchAccessibleTargets(cfg.notion_token);
  return NextResponse.json(result);
}
