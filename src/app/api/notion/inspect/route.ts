import { NextRequest, NextResponse } from "next/server";
import { loadConfig, saveConfig } from "@/lib/config";
import {
  ensureLedgerSchema,
  extractYearMonth,
  getOrCreateMonthlyDatabase,
  inspectDatabase,
  inspectParentPage,
} from "@/lib/notion-service";
import type { NotionMode } from "@/lib/types";

export const runtime = "nodejs";

interface InspectRequestBody {
  notion_token?: string;
  notion_mode?: NotionMode;
  notion_parent_page_id?: string;
  notion_database_id?: string;
  target_year_month?: string;
  auto_setup_schema?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as InspectRequestBody;
    const cfg = loadConfig();

    const token = (body.notion_token || "").trim() || cfg.notion_token;
    const mode: NotionMode =
      body.notion_mode === "single_db" || body.notion_mode === "monthly_page"
        ? body.notion_mode
        : cfg.notion_mode;
    const parentPageId =
      body.notion_parent_page_id !== undefined
        ? body.notion_parent_page_id.trim()
        : cfg.notion_parent_page_id;
    const dbId =
      body.notion_database_id !== undefined
        ? body.notion_database_id.trim()
        : cfg.notion_database_id;
    const autoSetup = body.auto_setup_schema !== false;

    saveConfig({
      ...(body.notion_token?.trim() ? { notion_token: token } : {}),
      notion_mode: mode,
      notion_parent_page_id: parentPageId,
      notion_database_id: dbId,
    });

    if (mode === "monthly_page") {
      const ym = body.target_year_month || extractYearMonth("");
      if (autoSetup) {
        const res = await getOrCreateMonthlyDatabase({
          token,
          parentPageId,
          yearMonth: ym,
          propMap: cfg.notion_property_map,
          categories: cfg.categories,
          cachedMonthlyDbs: cfg.monthly_databases,
        });
        if (res.ok && res.database_id) {
          const monthlyDbs = {
            ...cfg.monthly_databases,
            [ym]: res.database_id,
          };
          saveConfig({
            monthly_databases: monthlyDbs,
            ...(res.parent_page_id
              ? { notion_parent_page_id: res.parent_page_id }
              : {}),
          });
        }
        return NextResponse.json(res);
      }

      const parentRes = await inspectParentPage(token, parentPageId);
      return NextResponse.json(parentRes);
    }

    if (autoSetup) {
      const res = await ensureLedgerSchema(
        token,
        dbId,
        cfg.notion_property_map,
        cfg.categories
      );
      if (res.ok && res.database_id) {
        saveConfig({ notion_database_id: res.database_id });
      }
      return NextResponse.json(res);
    }

    const res = await inspectDatabase(token, dbId);
    return NextResponse.json(res);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Notion接続テストに失敗しました。";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
