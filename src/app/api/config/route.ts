import { NextRequest, NextResponse } from "next/server";
import {
  getLocalIp,
  loadConfig,
  saveConfig,
  toPublicConfig,
} from "@/lib/config";
import type { AppConfig } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = loadConfig();
  return NextResponse.json({
    ok: true,
    config: toPublicConfig(cfg),
    local_ip: getLocalIp(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<AppConfig>;
    const updates: Partial<AppConfig> = {};

    if (typeof body.notion_token === "string" && body.notion_token.trim()) {
      updates.notion_token = body.notion_token.trim();
    }
    if (body.notion_mode === "monthly_page" || body.notion_mode === "single_db") {
      updates.notion_mode = body.notion_mode;
    }
    if (typeof body.notion_parent_page_id === "string") {
      updates.notion_parent_page_id = body.notion_parent_page_id.trim();
    }
    if (typeof body.notion_database_id === "string") {
      updates.notion_database_id = body.notion_database_id.trim();
    }
    if (body.monthly_databases && typeof body.monthly_databases === "object") {
      updates.monthly_databases = body.monthly_databases;
    }
    if (typeof body.model_id === "string" && body.model_id.trim()) {
      updates.model_id = body.model_id.trim();
    }
    if (Array.isArray(body.categories)) {
      updates.categories = body.categories
        .map((c) => String(c).trim())
        .filter(Boolean);
    }
    if (Array.isArray(body.category_rules)) {
      updates.category_rules = body.category_rules
        .filter((r) => r && typeof r.keyword === "string" && typeof r.category === "string")
        .map((r) => ({ keyword: r.keyword.trim(), category: r.category.trim() }));
    }
    if (body.notion_property_map && typeof body.notion_property_map === "object") {
      updates.notion_property_map = body.notion_property_map;
    }

    const updated = saveConfig(updates);
    return NextResponse.json({
      ok: true,
      config: toPublicConfig(updated),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "設定の保存に失敗しました。";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
