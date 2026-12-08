import { NextResponse } from "next/server";
import { isAuthEnabled } from "@/lib/auth";
import { getGeminiApiKey, getLocalIp, loadConfig } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = loadConfig();
  const hasGeminiKey = Boolean(getGeminiApiKey());
  const hasNotionTarget =
    cfg.notion_mode === "monthly_page"
      ? Boolean(cfg.notion_parent_page_id)
      : Boolean(cfg.notion_database_id);

  return NextResponse.json({
    ok: true,
    local_ip: getLocalIp(),
    gemini_configured: hasGeminiKey,
    configured_model_id: cfg.model_id,
    notion_configured: Boolean(cfg.notion_token && hasNotionTarget),
    auth_enabled: isAuthEnabled(),
  });
}
