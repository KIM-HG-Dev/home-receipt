import { GoogleGenAI, ThinkingLevel, type ThinkingConfig } from "@google/genai";
import type { CategoryRule, ReceiptData, ReceiptItem } from "./types";

interface RawParsedItem {
  name?: unknown;
  quantity?: unknown;
  unit_price?: unknown;
  discount?: unknown;
  printed_amount?: unknown;
  amount?: unknown;
  tax_included?: unknown;
  tax_rate?: unknown;
  category?: unknown;
  note?: unknown;
}

interface RawParsedReceipt {
  merchant?: unknown;
  date?: unknown;
  time?: unknown;
  payment_method?: unknown;
  tax_type?: unknown;
  subtotal_amount?: unknown;
  tax_amount?: unknown;
  total_amount?: unknown;
  items?: unknown;
}

function toInt(val: unknown, defaultVal = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.trunc(val);
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[^\d-]/g, "");
    if (cleaned && cleaned !== "-") {
      const parsed = parseInt(cleaned, 10);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return defaultVal;
}

function parseJsonFromText(text: string): RawParsedReceipt {
  let cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
  if (fenceMatch) {
    cleaned = fenceMatch[1];
  } else {
    const braceMatch = cleaned.match(/(\{[\s\S]*\})/);
    if (braceMatch) {
      cleaned = braceMatch[1];
    }
  }

  try {
    return JSON.parse(cleaned) as RawParsedReceipt;
  } catch {
    const fixed = cleaned.replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(fixed) as RawParsedReceipt;
  }
}

interface TempItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  discount: number;
  printed_amount: number;
  tax_included: boolean;
  tax_rate: number;
  category: string;
  note: string;
}

function applyCategoryRules(
  items: TempItem[],
  categoryRules: CategoryRule[],
  validCategories: string[]
): TempItem[] {
  return items.map((item) => {
    const name = item.name.trim();
    let matchedCat: string | null = null;

    for (const rule of categoryRules) {
      const keywords = (rule.keyword || "")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      for (const kw of keywords) {
        if (kw && name.includes(kw)) {
          matchedCat = rule.category;
          break;
        }
      }
      if (matchedCat) break;
    }

    if (matchedCat) {
      return { ...item, category: matchedCat };
    }

    const currentCat = item.category || "その他";
    if (!validCategories.includes(currentCat)) {
      const fuzzy = validCategories.find(
        (vc) => currentCat.includes(vc) || vc.includes(currentCat)
      );
      return { ...item, category: fuzzy || "その他" };
    }

    return item;
  });
}

function formatTodayJst(): string {
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 10);
}

function buildPrompt(
  categories: string[],
  categoryRules: CategoryRule[],
  todayStr: string
): string {
  const categoriesStr = categories.join(", ");
  const rulesHint = categoryRules
    .slice(0, 15)
    .map((r) => `- '${r.keyword}' を含む場合 -> '${r.category}'`)
    .join("\n");

  return `あなたは日本のレシートOCRおよび家計簿の品目分類・消費税（内税/外税）計算に特化した専門AIです。
添付されたレシート画像を正確に読み取り、各購入品目（行単位）とレシート要約情報を以下のJSON形式のみで出力してください。説明文や挨拶は一切含めず、純粋なJSONのみを返してください。
※レシート画像が横向き・逆さまの場合でも、文字の向きを正確に認識して読み取ってください。

[使用可能なカテゴリー一覧]
${categoriesStr}

[品目別カテゴリー分類ガイド]
${rulesHint}

[重要: 内税（税込表記）と外税（税抜表記）の判定ルール]
日本のレシートは店舗によって各品目の印字金額が「内税（税込）」か「外税（税抜）」か異なります。必ずレシート下部の小計・税額・合計欄を確認して正確に判定してください：
1. 【内税（税込）のレシートの特徴】:
   - レシート下部に「(10%内税対象額 ¥3,143)」「(10%内税額 ¥285)」「(8%内税対象額 ¥1,581)」「(8%内税額 ¥117)」「（内消費税等 ¥XX）」のように**「内税」「内消費税」**と記載されている場合。
   - または、**「小計」の金額と最終「合計」の金額が同じ**場合（例: 小計 ¥4,724 ＝ 合計 ¥4,724）。
   - この場合はすべての品目がすでに税込（内税）価格なので、必ず \`tax_type\`: \`"内税"\`、全品目の \`tax_included\`: \`true\` に設定してください！
2. 【外税（税抜）のレシートの特徴】:
   - レシート下部に「外税 8% ¥XX」「外税額」「消費税等 ¥XX」と書かれており、**「小計」よりも最終「合計」の方が消費税分だけ高い**場合（例: 小計 ¥1,000 ＋ 外税 ¥80 ＝ 合計 ¥1,080）。
   - この場合のみ \`tax_type\`: \`"外税"\`、該当品目の \`tax_included\`: \`false\` に設定してください。
3. 【まとめ売り値引・セット値引の注意点】:
   - 品目の下に「●まとめ売り値引 -107 / (2個¥3,143 × 1組)」のように2行で割引が印字されている場合、下の行「(2個¥3,143 × 1組)」は**新しい別品目ではなく割引後の内訳説明**です！絶対に同じ品目を2回重複して配列に入れないでください。
   - この場合、その品目の \`unit_price\` は \`1625\`、\`quantity\` は \`2\`、\`discount\` は \`107\`、\`printed_amount\` は割引後の \`3143\`（3250 - 107）とし、\`note\` に \`"まとめ売り値引 -¥107 (定価¥3,250)"\` と記載します。
4. 【税率（8% / 10%）の判定】:
   - 軽減税率対象マーク（「※」「＊」「軽」「8%」など）がある品目、または飲食料品（酒類・外食を除く）は \`tax_rate\`: \`8\` とします。
   - 「内」マークのみの非食品（おむつ・日用品・生活雑貨・酒類・外食など）は \`tax_rate\`: \`10\` とします。

[抽出ルール]
1. \`merchant\`: 決済場所・店舗名（例: "ドラッグストアmac 久万ノ台店", "セブン-イレブン 新宿店"）。
2. \`date\`: レシートに記載された決済日（必ず "YYYY-MM-DD" 形式、読み取れない場合は "${todayStr}"）。
3. \`time\`: 決済時刻（"HH:MM" 形式、不明な場合は ""）。
4. \`payment_method\`: 決済手段（"d払い"、"PayPay"、"楽天ペイ"、"iD"、"QUICPay"、"Suica" などは \`"電子マネー・QR決済"\`、クレジットは \`"カード"\`、現金は \`"現金"\`、それ以外は \`"その他"\`）。
5. \`tax_type\`: レシート全体の税表記タイプ（\`"内税"\` または \`"外税"\`）。
6. \`subtotal_amount\`: レシートに印字された「小計」金額（整数）。
7. \`tax_amount\`: レシートに記載された消費税合計額（整数）。
8. \`total_amount\`: レシートの最終「合計」決済金額（税込の実支払総額、整数）。
9. \`items\`: 購入した個別品目の配列（同じ品目を重複出力しないこと）。
   各品目オブジェクトは以下のフィールドを持ちます:
   - \`name\`: 品目名（レシートの商品名を読みやすく整理）
   - \`quantity\`: 数量（整数、デフォルト1）
   - \`unit_price\`: 割引前の1個あたり単価（整数）
   - \`discount\`: 該当品目の値引・割引額（割引がない場合は 0、割引がある場合は正の整数 例: 107）
   - \`printed_amount\`: 値引反映後のその品目の小計金額（整数、数量 * 単価 - 割引額）
   - \`tax_included\`: 税込（内税）なら \`true\`、税抜（外税）なら \`false\`
   - \`tax_rate\`: 適用税率（\`8\` または \`10\`）
   - \`category\`: 上記 [使用可能なカテゴリー一覧] の中から最も適切なカテゴリーを1つ選択
   - \`note\`: 割引やポイント倍率、軽減税率などの備考メモ（例: "まとめ売り値引 -¥107 (定価¥3,250)"、"ポイント7倍" など。特記事項がない場合は ""）

[出力JSONスキーマ例]
{
  "merchant": "ドラッグストアmac 久万ノ台店",
  "date": "2026-11-01",
  "time": "17:29",
  "payment_method": "電子マネー・QR決済",
  "tax_type": "内税",
  "subtotal_amount": 4724,
  "tax_amount": 402,
  "total_amount": 4724,
  "items": [
    {
      "name": "四国乳業 みんなの牛乳",
      "quantity": 2,
      "unit_price": 116,
      "discount": 0,
      "printed_amount": 232,
      "tax_included": true,
      "tax_rate": 8,
      "category": "食費 - 飲料・軽食",
      "note": "ポイントクーポン P:7倍"
    },
    {
      "name": "マミーポコパンツ",
      "quantity": 2,
      "unit_price": 1625,
      "discount": 107,
      "printed_amount": 3143,
      "tax_included": true,
      "tax_rate": 10,
      "category": "日用品・生活雑貨",
      "note": "まとめ売り値引 -¥107 (定価¥3,250)"
    }
  ]
}`;
}

const TEN_PERCENT_CATEGORIES = new Set([
  "日用品・生活雑貨",
  "医療・健康",
  "交通・車両",
  "交際・酒類",
  "教養・文具・娯楽",
  "衣服・美容",
]);

const FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
];

const PER_MODEL_TIMEOUT_MS = 15_000;

function getThinkingConfigForModel(modelId: string): ThinkingConfig | undefined {
  const id = modelId.toLowerCase();
  if (id.startsWith("gemini-3") || id.startsWith("gemini-4")) {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  if (id.startsWith("gemini-2.5")) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("404") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("not found")
  );
}

function isTimeoutError(err: unknown): boolean {
  if (err instanceof Error && err.name === "AbortError") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("aborted") ||
    msg.includes("AbortError") ||
    msg.includes("timeout") ||
    msg.includes("TIMEOUT") ||
    msg.includes("DEADLINE_EXCEEDED")
  );
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    isTimeoutError(err) ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("overloaded") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

function formatGeminiError(err: unknown): string {
  if (isTimeoutError(err)) {
    return "応答タイムアウト (15秒超過)";
  }
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed.error?.message) {
      const code = parsed.error.code ? `[${parsed.error.code}] ` : "";
      return `${code}${parsed.error.message}`;
    }
  } catch {
    // not raw JSON
  }
  return raw;
}

async function generateOnceWithTimeout(params: {
  ai: GoogleGenAI;
  model: string;
  base64Image: string;
  mimeType: string;
  prompt: string;
  thinkingConfig?: ThinkingConfig;
}): Promise<string> {
  const { ai, model, base64Image, mimeType, prompt, thinkingConfig } = params;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: mimeType || "image/jpeg",
            data: base64Image,
          },
        },
        { text: prompt },
      ],
      config: {
        responseMimeType: "application/json",
        temperature: 0.1,
        ...(thinkingConfig ? { thinkingConfig } : {}),
        abortSignal: controller.signal,
      },
    });

    const text = response.text || "";
    if (!text.trim()) {
      throw new Error("Gemini API から応答テキストを取得できませんでした。");
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiWithRetryAndFallback(params: {
  ai: GoogleGenAI;
  primaryModel: string;
  base64Image: string;
  mimeType: string;
  prompt: string;
}): Promise<{ text: string; usedModel: string }> {
  const { ai, primaryModel, base64Image, mimeType, prompt } = params;

  // Keep candidate list concise (max 3 models) so total worst-case stays well under 60s
  const candidates = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ].slice(0, 3);

  let lastError: unknown = null;

  for (const currentModel of candidates) {
    const thinkingConfig = getThinkingConfigForModel(currentModel);
    try {
      const text = await generateOnceWithTimeout({
        ai,
        model: currentModel,
        base64Image,
        mimeType,
        prompt,
        thinkingConfig,
      });
      return { text, usedModel: currentModel };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      // If a model rejects thinkingConfig with 400 INVALID_ARGUMENT, retry once without thinkingConfig
      if (
        thinkingConfig &&
        (errMsg.includes("thinking") || errMsg.includes("INVALID_ARGUMENT"))
      ) {
        try {
          const text = await generateOnceWithTimeout({
            ai,
            model: currentModel,
            base64Image,
            mimeType,
            prompt,
          });
          return { text, usedModel: currentModel };
        } catch (retryErr) {
          lastError = retryErr;
          if (!isRetryableGeminiError(retryErr) && !isModelNotFoundError(retryErr)) {
            throw new Error(formatGeminiError(retryErr));
          }
          continue;
        }
      }

      lastError = err;
      if (!isRetryableGeminiError(err) && !isModelNotFoundError(err)) {
        throw new Error(formatGeminiError(err));
      }
      // On 503 / 429 / 404 / timeout, immediately advance to next faster fallback model
    }
  }

  throw new Error(
    `Gemini API サーバーが混雑しているかタイムアウトしました。少し時間を置いて再試行してください。詳細: ${formatGeminiError(lastError)}`
  );
}

export async function extractReceiptWithGemini(params: {
  apiKey: string;
  modelId: string;
  imageBuffer: Buffer;
  mimeType: string;
  categories: string[];
  categoryRules: CategoryRule[];
}): Promise<ReceiptData> {
  const { apiKey, modelId, imageBuffer, mimeType, categories, categoryRules } =
    params;

  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY が設定されていません。.env ファイルに GEMINI_API_KEY を設定してサーバーを再起動してください。"
    );
  }

  const startTime = Date.now();
  const todayStr = formatTodayJst();
  const prompt = buildPrompt(categories, categoryRules, todayStr);

  const ai = new GoogleGenAI({ apiKey });
  const { text: rawOutput, usedModel } = await callGeminiWithRetryAndFallback({
    ai,
    primaryModel: modelId,
    base64Image: imageBuffer.toString("base64"),
    mimeType: mimeType || "image/jpeg",
    prompt,
  });

  const parsed = parseJsonFromText(rawOutput);
  const rawItems = Array.isArray(parsed.items)
    ? (parsed.items as RawParsedItem[])
    : [];

  let receiptTaxType = String(parsed.tax_type || "内税").trim() || "内税";
  const subtotalParsed = toInt(parsed.subtotal_amount, 0);
  const totalAmountParsed = toInt(parsed.total_amount, 0);

  // First pass: normalize fields & printed amounts
  const rawTempItems: TempItem[] = [];
  rawItems.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;

    const qty = toInt(item.quantity, 1);
    let printedAmt = toInt(
      item.printed_amount !== undefined ? item.printed_amount : item.amount,
      0
    );
    const unitP = toInt(
      item.unit_price !== undefined ? item.unit_price : printedAmt,
      printedAmt
    );
    let discount = Math.abs(toInt(item.discount, 0));
    const expectedOrig = unitP * qty;

    if (discount > 0 && printedAmt === expectedOrig) {
      printedAmt = expectedOrig - discount;
    } else if (printedAmt === 0 && unitP !== 0) {
      printedAmt = expectedOrig - discount;
    }

    if (discount === 0 && expectedOrig > printedAmt && printedAmt > 0) {
      discount = expectedOrig - printedAmt;
    }

    const taxIncluded =
      typeof item.tax_included === "boolean"
        ? item.tax_included
        : !receiptTaxType.includes("外");

    const catStr = String(item.category || "その他").trim();
    const defaultRate =
      catStr.includes("食費") && !catStr.includes("外食") ? 8 : 10;
    let taxRate = toInt(item.tax_rate, defaultRate);
    if (![0, 8, 10].includes(taxRate)) {
      taxRate = defaultRate;
    }

    rawTempItems.push({
      id: `item-${idx + 1}`,
      name: String(item.name || `品目 ${idx + 1}`).trim(),
      quantity: qty,
      unit_price: unitP,
      discount,
      printed_amount: printedAmt,
      tax_included: taxIncluded,
      tax_rate: taxRate,
      category: catStr,
      note: String(item.note || "").trim(),
    });
  });

  // Deduplicate if AI accidentally output bundle-discount summary lines as duplicate items
  const rawSum = rawTempItems.reduce((acc, i) => acc + i.printed_amount, 0);
  let tempItems: TempItem[];
  if (totalAmountParsed > 0 && rawSum > totalAmountParsed * 1.15) {
    const seenKeys = new Set<string>();
    tempItems = [];
    for (const it of rawTempItems) {
      const key = `${it.name}::${it.quantity}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      tempItems.push(it);
    }
  } else {
    tempItems = rawTempItems;
  }

  tempItems = applyCategoryRules(tempItems, categoryRules, categories);

  // Update tax_rate if category rules reassigned a non-food category
  for (const item of tempItems) {
    if (TEN_PERCENT_CATEGORIES.has(item.category)) {
      item.tax_rate = 10;
    }
  }

  // Mathematical cross-check for 内税 vs 外税
  const printedSum = tempItems.reduce((acc, i) => acc + i.printed_amount, 0);
  if (
    subtotalParsed > 0 &&
    totalAmountParsed > 0 &&
    Math.abs(subtotalParsed - totalAmountParsed) <= 2
  ) {
    receiptTaxType = "内税";
    for (const item of tempItems) item.tax_included = true;
  } else if (totalAmountParsed > 0 && printedSum > 0) {
    const ratio = totalAmountParsed / printedSum;
    if (Math.abs(totalAmountParsed - printedSum) <= 5) {
      receiptTaxType = "内税";
      for (const item of tempItems) item.tax_included = true;
    } else if (
      ratio >= 1.065 &&
      ratio <= 1.115 &&
      !receiptTaxType.includes("内")
    ) {
      receiptTaxType = "外税";
      for (const item of tempItems) item.tax_included = false;
    }
  }

  // Second pass: compute tax-inclusive final amount and enrich notes
  const normalizedItems: ReceiptItem[] = tempItems.map((item) => {
    const noteParts: string[] = [];
    if (item.note) {
      noteParts.push(item.note);
    }

    const expectedOrig = item.unit_price * item.quantity;
    if (item.discount > 0 && !item.note.includes(String(item.discount))) {
      noteParts.push(
        `割引 -¥${item.discount.toLocaleString("ja-JP")} (定価 ¥${expectedOrig.toLocaleString("ja-JP")})`
      );
    }

    let finalAmt = item.printed_amount;
    if (!item.tax_included && item.tax_rate > 0 && item.printed_amount > 0) {
      finalAmt = Math.round((item.printed_amount * (100 + item.tax_rate)) / 100);
      const taxNote = `外税${item.tax_rate}% (税抜 ¥${item.printed_amount.toLocaleString("ja-JP")})`;
      if (!item.note.includes("税抜") && !item.note.includes("外税")) {
        noteParts.push(taxNote);
      }
    }

    return {
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount: item.discount,
      printed_amount: item.printed_amount,
      tax_included: item.tax_included,
      tax_rate: item.tax_rate,
      amount: finalAmt,
      category: item.category,
      note: noteParts.join(" / "),
    };
  });

  // Reconcile 1~3 yen tax rounding discrepancy on 外税 receipts
  let calcSum = normalizedItems.reduce((acc, i) => acc + i.amount, 0);
  const maxAdjust = Math.max(5, normalizedItems.length * 2);
  if (
    receiptTaxType === "外税" &&
    totalAmountParsed > 0 &&
    normalizedItems.length > 0 &&
    Math.abs(totalAmountParsed - calcSum) > 0 &&
    Math.abs(totalAmountParsed - calcSum) <= maxAdjust
  ) {
    const diff = totalAmountParsed - calcSum;
    let largest = normalizedItems[0];
    for (const item of normalizedItems) {
      if (item.amount > largest.amount) largest = item;
    }
    largest.amount += diff;
    calcSum = normalizedItems.reduce((acc, i) => acc + i.amount, 0);
  }

  const totalAmount = totalAmountParsed > 0 ? totalAmountParsed : calcSum;
  const elapsedSeconds = Number(((Date.now() - startTime) / 1000).toFixed(2));

  return {
    merchant: String(parsed.merchant || "不明な店舗").trim() || "不明な店舗",
    date: String(parsed.date || todayStr).trim() || todayStr,
    time: String(parsed.time || "").trim(),
    payment_method:
      String(parsed.payment_method || "カード").trim() || "カード",
    tax_type: receiptTaxType,
    printed_subtotal: printedSum,
    total_amount: totalAmount,
    items: normalizedItems,
    raw_output: rawOutput,
    elapsed_seconds: elapsedSeconds,
    model_id: usedModel,
  };
}
