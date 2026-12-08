import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { addHistory, loadConfig, saveConfig } from "@/lib/config";
import { saveReceiptItemsToNotion } from "@/lib/notion-service";
import type { NotionMode, ReceiptData } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface SaveRequestBody extends ReceiptData {
  notion_token?: string;
  notion_mode?: NotionMode;
  notion_parent_page_id?: string;
  notion_database_id?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SaveRequestBody;
    const cfg = loadConfig();

    const token = (body.notion_token || "").trim() || cfg.notion_token;
    const mode: NotionMode =
      body.notion_mode === "single_db" || body.notion_mode === "monthly_page"
        ? body.notion_mode
        : cfg.notion_mode;
    const parentPageId =
      (body.notion_parent_page_id || "").trim() || cfg.notion_parent_page_id;
    const dbId =
      (body.notion_database_id || "").trim() || cfg.notion_database_id;

    const res = await saveReceiptItemsToNotion({
      token,
      databaseId: dbId,
      receiptData: body,
      propMap: cfg.notion_property_map,
      categories: cfg.categories,
      notionMode: mode,
      parentPageId,
      cachedMonthlyDbs: cfg.monthly_databases,
    });

    if (
      res.ok &&
      mode === "monthly_page" &&
      res.year_month &&
      res.database_id
    ) {
      const monthlyDbs = {
        ...cfg.monthly_databases,
        [res.year_month]: res.database_id,
      };
      saveConfig({ monthly_databases: monthlyDbs });
    }

    const historyEntry = {
      id: crypto.randomUUID().slice(0, 8),
      created_at: new Date().toISOString(),
      merchant: body.merchant,
      date: body.date,
      payment_method: body.payment_method,
      total_amount: body.total_amount,
      items: body.items || [],
      notion_saved: Boolean(res.ok),
      notion_count: res.created_count || 0,
      notion_pages: res.pages || [],
      database_title: res.database_title || "",
      database_url: res.database_url || "",
    };

    if (res.ok) {
      addHistory(historyEntry);
    }

    return NextResponse.json({
      ok: Boolean(res.ok),
      notion_result: res,
      history_entry: historyEntry,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Notionへの保存に失敗しました。";
    return NextResponse.json(
      { ok: false, notion_result: { ok: false, error: message } },
      { status: 500 }
    );
  }
}
