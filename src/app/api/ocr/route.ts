import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  addHistory,
  getGeminiApiKey,
  loadConfig,
  normalizeModelId,
  saveConfig,
} from "@/lib/config";
import { extractReceiptWithGemini } from "@/lib/gemini-ocr";
import { saveReceiptItemsToNotion } from "@/lib/notion-service";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "GEMINI_API_KEY が .env に設定されていません。プロジェクトルートの .env ファイルに GEMINI_API_KEY を入力してからサーバーを再起動してください。",
        },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const autoSaveNotion = formData.get("auto_save_notion") === "true";
    const overrideModel = formData.get("model_id");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "画像ファイルが見つかりません。" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return NextResponse.json(
        { ok: false, error: "空の画像ファイルです。" },
        { status: 400 }
      );
    }

    const imageBuffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || "image/jpeg";

    const cfg = loadConfig();
    const modelId = normalizeModelId(
      typeof overrideModel === "string" && overrideModel.trim()
        ? overrideModel
        : cfg.model_id
    );

    const receipt = await extractReceiptWithGemini({
      apiKey,
      modelId,
      imageBuffer,
      mimeType,
      categories: cfg.categories,
      categoryRules: cfg.category_rules,
    });

    let notionResult = null;
    const hasNotionTarget =
      cfg.notion_mode === "monthly_page"
        ? Boolean(cfg.notion_parent_page_id)
        : Boolean(cfg.notion_database_id);

    if (autoSaveNotion && cfg.notion_token && hasNotionTarget) {
      notionResult = await saveReceiptItemsToNotion({
        token: cfg.notion_token,
        databaseId: cfg.notion_database_id,
        receiptData: receipt,
        propMap: cfg.notion_property_map,
        categories: cfg.categories,
        notionMode: cfg.notion_mode,
        parentPageId: cfg.notion_parent_page_id,
        cachedMonthlyDbs: cfg.monthly_databases,
      });

      if (notionResult.ok) {
        if (
          cfg.notion_mode === "monthly_page" &&
          notionResult.year_month &&
          notionResult.database_id
        ) {
          const monthlyDbs = {
            ...cfg.monthly_databases,
            [notionResult.year_month]: notionResult.database_id,
          };
          saveConfig({ monthly_databases: monthlyDbs });
        }

        addHistory({
          id: crypto.randomUUID().slice(0, 8),
          created_at: new Date().toISOString(),
          merchant: receipt.merchant,
          date: receipt.date,
          payment_method: receipt.payment_method,
          total_amount: receipt.total_amount,
          items: receipt.items,
          notion_saved: true,
          notion_count: notionResult.created_count || 0,
          notion_pages: notionResult.pages || [],
          database_title: notionResult.database_title || "",
          database_url: notionResult.database_url || "",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      receipt,
      notion_result: notionResult,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "レシートOCR解析中に予期しないエラーが発生しました。";
    return NextResponse.json(
      { ok: false, error: `レシートOCR解析に失敗しました: ${message}` },
      { status: 500 }
    );
  }
}
