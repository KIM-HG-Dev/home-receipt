import type {
  NotionCreatedPage,
  NotionMode,
  NotionPropertyMap,
  NotionSaveResult,
  NotionTargetItem,
  ReceiptData,
} from "./types";

const NOTION_API_BASE = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";

function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
  };
}

export function extractNotionId(rawIdOrUrl: string): string {
  if (!rawIdOrUrl) return "";
  const cleaned = rawIdOrUrl.trim().split("?")[0].replace(/\/+$/, "");
  const match = cleaned.match(
    /([0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12})/
  );
  if (match) {
    return match[1].replace(/-/g, "");
  }
  const parts = cleaned.split("/");
  return parts[parts.length - 1] || "";
}

export function extractYearMonth(dateStr: string): string {
  if (dateStr) {
    const m = dateStr.trim().match(/^(\d{4})[-/.](\d{1,2})/);
    if (m) {
      const year = m[1];
      const month = parseInt(m[2], 10);
      if (month >= 1 && month <= 12) {
        return `${year}-${String(month).padStart(2, "0")}`;
      }
    }
  }
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 7);
}

export function formatMonthlyDbTitle(yearMonth: string): string {
  const parts = yearMonth.split("-");
  if (
    parts.length === 2 &&
    /^\d+$/.test(parts[0]) &&
    /^\d+$/.test(parts[1])
  ) {
    return `${parts[0]}年${String(parseInt(parts[1], 10)).padStart(2, "0")}月 家計簿`;
  }
  return `${yearMonth} 家計簿`;
}

async function readErrorMessage(resp: Response): Promise<string> {
  const text = await resp.text();
  try {
    const parsed = JSON.parse(text) as { message?: string };
    return parsed.message || text;
  } catch {
    return text;
  }
}

export async function searchAccessibleTargets(token: string): Promise<{
  ok: boolean;
  error?: string;
  pages?: NotionTargetItem[];
  databases?: NotionTargetItem[];
}> {
  if (!token) {
    return { ok: false, error: "Notion Integration Tokenがありません。" };
  }

  const resp = await fetch(`${NOTION_API_BASE}/search`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ page_size: 100 }),
  });

  if (!resp.ok) {
    const err = await readErrorMessage(resp);
    return {
      ok: false,
      error: `Notion API 検索エラー (${resp.status}): ${err}`,
    };
  }

  const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
  const results = json.results || [];
  const pages: NotionTargetItem[] = [];
  const databases: NotionTargetItem[] = [];

  for (const item of results) {
    if (item.archived || item.in_trash) continue;
    const objType = String(item.object || "");
    const rawId = String(item.id || "").replace(/-/g, "");
    const url = String(item.url || "");
    const parent = (item.parent || {}) as Record<string, unknown>;
    const parentType = String(parent.type || "");

    if (objType === "page") {
      if (parentType === "database_id") continue;
      let title = "無題のページ";
      const props = (item.properties || {}) as Record<
        string,
        { type?: string; title?: Array<{ plain_text?: string }> }
      >;
      for (const pval of Object.values(props)) {
        if (pval?.type === "title") {
          const joined = (pval.title || [])
            .map((t) => t.plain_text || "")
            .join("");
          if (joined) title = joined;
          break;
        }
      }
      pages.push({ id: rawId, title, url, parent_type: parentType });
    } else if (objType === "database") {
      const tArr = (item.title || []) as Array<{ plain_text?: string }>;
      const title =
        tArr.map((t) => t.plain_text || "").join("") || "無題のデータベース";
      databases.push({ id: rawId, title, url, parent_type: parentType });
    }
  }

  return { ok: true, pages, databases };
}

function desiredPropertiesSchema(
  propMap: NotionPropertyMap,
  categories: string[],
  includeTitle = true
): Record<string, unknown> {
  const schema: Record<string, unknown> = {
    [propMap.category || "カテゴリー"]: {
      select: { options: categories.map((c) => ({ name: c })) },
    },
    [propMap.date || "決済日"]: { date: {} },
  };

  if (includeTitle) {
    schema[propMap.item_name || "品目名"] = { title: {} };
  }

  schema[propMap.amount || "金額"] = { number: { format: "yen" } };
  schema[propMap.quantity || "数量"] = { number: { format: "number" } };
  schema[propMap.payment_method || "決済手段"] = {
    select: {
      options: [
        { name: "カード" },
        { name: "現金" },
        { name: "電子マネー・QR決済" },
        { name: "その他" },
      ],
    },
  };
  schema[propMap.merchant || "決済場所"] = { rich_text: {} };
  schema[propMap.note || "備考"] = { rich_text: {} };

  return schema;
}

export async function inspectParentPage(
  token: string,
  parentPageId: string
): Promise<{
  ok: boolean;
  error?: string;
  parent_page_id?: string;
  title?: string;
  url?: string;
  child_databases?: Array<{ id: string; title: string }>;
}> {
  let cleanPageId = extractNotionId(parentPageId);
  if (!token) {
    return { ok: false, error: "Notion Integration Tokenを入力してください。" };
  }

  let resp: Response | null = null;
  if (cleanPageId) {
    resp = await fetch(`${NOTION_API_BASE}/pages/${cleanPageId}`, {
      headers: headers(token),
    });
  }

  if (!resp || !resp.ok) {
    const targets = await searchAccessibleTargets(token);
    if (targets.ok && targets.pages && targets.pages.length > 0) {
      cleanPageId = targets.pages[0].id;
      resp = await fetch(`${NOTION_API_BASE}/pages/${cleanPageId}`, {
        headers: headers(token),
      });
    } else {
      return {
        ok: false,
        error:
          "連携可能なNotionページが見つかりません。Notionで家計簿用のページを開き、右上の「•••」→「接続 (Connections)」からインテグレーションを追加してください。",
      };
    }
  }

  let pageData = (await resp.json()) as Record<string, unknown>;
  if (pageData.archived || pageData.in_trash) {
    const targets = await searchAccessibleTargets(token);
    if (targets.ok && targets.pages && targets.pages.length > 0) {
      cleanPageId = targets.pages[0].id;
      resp = await fetch(`${NOTION_API_BASE}/pages/${cleanPageId}`, {
        headers: headers(token),
      });
      pageData = (await resp.json()) as Record<string, unknown>;
    }
  }

  let pageTitle = "家計簿 親ページ";
  const props = (pageData.properties || {}) as Record<
    string,
    { type?: string; title?: Array<{ plain_text?: string }> }
  >;
  for (const pval of Object.values(props)) {
    if (pval?.type === "title") {
      const joined = (pval.title || [])
        .map((t) => t.plain_text || "")
        .join("");
      if (joined) pageTitle = joined;
      break;
    }
  }

  const childrenResp = await fetch(
    `${NOTION_API_BASE}/blocks/${cleanPageId}/children?page_size=100`,
    { headers: headers(token) }
  );
  const childDbs: Array<{ id: string; title: string }> = [];
  if (childrenResp.ok) {
    const childJson = (await childrenResp.json()) as {
      results?: Array<Record<string, unknown>>;
    };
    for (const block of childJson.results || []) {
      if (
        block.type === "child_database" &&
        !block.archived &&
        !block.in_trash
      ) {
        const cd = (block.child_database || {}) as { title?: string };
        childDbs.push({
          id: String(block.id || "").replace(/-/g, ""),
          title: cd.title || "",
        });
      }
    }
  }

  return {
    ok: true,
    parent_page_id: cleanPageId,
    title: pageTitle,
    url: String(pageData.url || ""),
    child_databases: childDbs,
  };
}

export interface InspectDbResult {
  ok: boolean;
  error?: string;
  database_id?: string;
  title?: string;
  url?: string;
  archived?: boolean;
  in_trash?: boolean;
  properties?: Record<string, { type: string; name: string }>;
  raw_properties?: Record<string, { type?: string }>;
  year_month?: string;
  parent_page_id?: string;
  parent_page_title?: string;
  created_new?: boolean;
}

export async function inspectDatabase(
  token: string,
  databaseId: string,
  allowFallback = true
): Promise<InspectDbResult> {
  let cleanDbId = extractNotionId(databaseId);
  if (!token) {
    return { ok: false, error: "Notion Integration Tokenを入力してください。" };
  }

  let resp: Response | null = null;
  if (cleanDbId) {
    resp = await fetch(`${NOTION_API_BASE}/databases/${cleanDbId}`, {
      headers: headers(token),
    });
  }

  if ((!resp || !resp.ok) && allowFallback) {
    const targets = await searchAccessibleTargets(token);
    if (targets.ok && targets.databases && targets.databases.length > 0) {
      cleanDbId = targets.databases[0].id;
      resp = await fetch(`${NOTION_API_BASE}/databases/${cleanDbId}`, {
        headers: headers(token),
      });
    }
  }

  if (!resp || !resp.ok) {
    const err = resp ? await readErrorMessage(resp) : "Database IDが未指定です";
    return {
      ok: false,
      error: `データベースが見つかりません (${resp ? resp.status : 404}): ${err}。Notionで対象ページまたはデータベースにインテグレーションを接続(Connections)してください。`,
    };
  }

  const data = (await resp.json()) as Record<string, unknown>;
  const titleParts = (data.title || []) as Array<{ plain_text?: string }>;
  const dbTitle =
    titleParts.map((t) => t.plain_text || "").join("") || "無題のデータベース";
  const rawProps = (data.properties || {}) as Record<
    string,
    { type?: string }
  >;

  const propSummary: Record<string, { type: string; name: string }> = {};
  for (const [k, v] of Object.entries(rawProps)) {
    propSummary[k] = { type: v?.type || "", name: k };
  }

  return {
    ok: true,
    database_id: cleanDbId,
    title: dbTitle,
    url: String(data.url || ""),
    archived: Boolean(data.archived),
    in_trash: Boolean(data.in_trash),
    properties: propSummary,
    raw_properties: rawProps,
  };
}

export async function ensureLedgerSchema(
  token: string,
  databaseId: string,
  propMap: NotionPropertyMap,
  categories: string[]
): Promise<InspectDbResult> {
  const info = await inspectDatabase(token, databaseId);
  if (!info.ok || !info.database_id || !info.raw_properties) {
    return info;
  }

  const cleanDbId = info.database_id;
  const existingProps = info.raw_properties;

  let titlePropName: string | null = null;
  for (const [pname, pval] of Object.entries(existingProps)) {
    if (pval?.type === "title") {
      titlePropName = pname;
      break;
    }
  }

  const desiredTitleName = propMap.item_name || "品目名";
  const updates: Record<string, unknown> = {};

  if (
    titlePropName &&
    titlePropName !== desiredTitleName &&
    !(desiredTitleName in existingProps)
  ) {
    updates[titlePropName] = { name: desiredTitleName };
  }

  const desiredSchema = desiredPropertiesSchema(propMap, categories, false);
  for (const [colName, colDef] of Object.entries(desiredSchema)) {
    if (!(colName in existingProps)) {
      updates[colName] = colDef;
    }
  }

  if (Object.keys(updates).length > 0) {
    const resp = await fetch(`${NOTION_API_BASE}/databases/${cleanDbId}`, {
      method: "PATCH",
      headers: headers(token),
      body: JSON.stringify({ properties: updates }),
    });

    if (!resp.ok) {
      const err = await readErrorMessage(resp);
      return {
        ok: false,
        error: `データベース属性の更新に失敗しました (${resp.status}): ${err}`,
      };
    }
  }

  return inspectDatabase(token, cleanDbId, false);
}

export async function getOrCreateMonthlyDatabase(params: {
  token: string;
  parentPageId: string;
  yearMonth: string;
  propMap: NotionPropertyMap;
  categories: string[];
  cachedMonthlyDbs?: Record<string, string>;
}): Promise<InspectDbResult> {
  const {
    token,
    parentPageId,
    yearMonth,
    propMap,
    categories,
    cachedMonthlyDbs,
  } = params;

  if (!token) {
    return { ok: false, error: "Notion Integration Tokenが必要です。" };
  }

  const targetTitle = formatMonthlyDbTitle(yearMonth);

  // 1. Check cached DB ID first
  if (cachedMonthlyDbs && cachedMonthlyDbs[yearMonth]) {
    const cachedId = extractNotionId(cachedMonthlyDbs[yearMonth]);
    if (cachedId) {
      const check = await inspectDatabase(token, cachedId, false);
      if (check.ok && !check.archived && !check.in_trash) {
        const ensured = await ensureLedgerSchema(
          token,
          cachedId,
          propMap,
          categories
        );
        return { ...ensured, year_month: yearMonth, created_new: false };
      }
    }
  }

  // 2. Inspect parent page
  const parentInfo = await inspectParentPage(token, parentPageId);
  if (!parentInfo.ok || !parentInfo.parent_page_id) {
    return { ok: false, error: parentInfo.error };
  }

  const resolvedParentId = parentInfo.parent_page_id;

  for (const childDb of parentInfo.child_databases || []) {
    if (childDb.title === targetTitle || childDb.title.includes(yearMonth)) {
      const ensured = await ensureLedgerSchema(
        token,
        childDb.id,
        propMap,
        categories
      );
      if (ensured.ok) {
        return {
          ...ensured,
          year_month: yearMonth,
          parent_page_id: resolvedParentId,
          parent_page_title: parentInfo.title || "",
          created_new: false,
        };
      }
    }
  }

  // 3. Create new monthly inline database under resolvedParentId
  const propertiesSchema = desiredPropertiesSchema(propMap, categories, true);
  const createPayload = {
    parent: { type: "page_id", page_id: resolvedParentId },
    icon: { type: "emoji", emoji: "🧾" },
    is_inline: true,
    title: [{ type: "text", text: { content: targetTitle } }],
    properties: propertiesSchema,
  };

  const resp = await fetch(`${NOTION_API_BASE}/databases`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify(createPayload),
  });

  if (!resp.ok) {
    const err = await readErrorMessage(resp);
    return {
      ok: false,
      error: `月別データベースの作成に失敗しました (${resp.status}): ${err}`,
    };
  }

  const createdDb = (await resp.json()) as { id?: string };
  const newDbId = String(createdDb.id || "").replace(/-/g, "");
  const inspected = await inspectDatabase(token, newDbId, false);
  return {
    ...inspected,
    year_month: yearMonth,
    parent_page_id: resolvedParentId,
    parent_page_title: parentInfo.title || "",
    created_new: true,
  };
}

function buildPropertyValue(
  propType: string,
  value: unknown
): Record<string, unknown> | null {
  if (value === null || value === undefined) return null;

  if (propType === "title") {
    return { title: [{ text: { content: String(value) } }] };
  }
  if (propType === "rich_text") {
    return { rich_text: [{ text: { content: String(value) } }] };
  }
  if (propType === "number") {
    const num = Number(value);
    return { number: Number.isFinite(num) ? Math.trunc(num) : 0 };
  }
  if (propType === "select") {
    const valStr = String(value).trim();
    if (!valStr) return null;
    return { select: { name: valStr.replace(/,/g, " ") } };
  }
  if (propType === "multi_select") {
    const valStr = String(value).trim();
    if (!valStr) return null;
    return { multi_select: [{ name: valStr.replace(/,/g, " ") }] };
  }
  if (propType === "date") {
    const valStr = String(value).trim();
    if (!valStr) return null;
    return { date: { start: valStr } };
  }
  return null;
}

export async function saveReceiptItemsToNotion(params: {
  token: string;
  databaseId: string;
  receiptData: ReceiptData;
  propMap: NotionPropertyMap;
  categories: string[];
  notionMode: NotionMode;
  parentPageId: string;
  cachedMonthlyDbs?: Record<string, string>;
}): Promise<NotionSaveResult> {
  const {
    token,
    databaseId,
    receiptData,
    propMap,
    categories,
    notionMode,
    parentPageId,
    cachedMonthlyDbs,
  } = params;

  const dateStr = receiptData.date || "";
  const yearMonth = extractYearMonth(dateStr);

  const schemaRes =
    notionMode === "monthly_page"
      ? await getOrCreateMonthlyDatabase({
          token,
          parentPageId,
          yearMonth,
          propMap,
          categories,
          cachedMonthlyDbs,
        })
      : await ensureLedgerSchema(token, databaseId, propMap, categories);

  if (!schemaRes.ok || !schemaRes.database_id || !schemaRes.properties) {
    return { ok: false, error: schemaRes.error || "Notion DBスキーマ確認に失敗しました。" };
  }

  const cleanDbId = schemaRes.database_id;
  const dbTitle = schemaRes.title || "";
  const dbUrl = schemaRes.url || "";
  const dbProps = schemaRes.properties;

  let titleCol = propMap.item_name || "品目名";
  if (!(titleCol in dbProps)) {
    for (const [k, v] of Object.entries(dbProps)) {
      if (v.type === "title") {
        titleCol = k;
        break;
      }
    }
  }

  const merchant = receiptData.merchant || "不明な店舗";
  const paymentMethod = receiptData.payment_method || "カード";
  const items = receiptData.items || [];

  if (items.length === 0) {
    return { ok: false, error: "保存する品目がありません。" };
  }

  const createdPages: NotionCreatedPage[] = [];
  const errors: string[] = [];

  for (const item of items) {
    const propsPayload: Record<string, unknown> = {};
    const fieldValues: Record<string, unknown> = {
      [propMap.category || "カテゴリー"]: item.category || "その他",
      [propMap.date || "決済日"]: dateStr,
      [titleCol]: item.name || "品目",
      [propMap.amount || "金額"]: item.amount ?? 0,
      [propMap.quantity || "数量"]: item.quantity ?? 1,
      [propMap.payment_method || "決済手段"]: paymentMethod,
      [propMap.merchant || "決済場所"]: merchant,
      [propMap.note || "備考"]: item.note || "",
    };

    for (const [colName, val] of Object.entries(fieldValues)) {
      if (colName in dbProps) {
        const built = buildPropertyValue(dbProps[colName].type, val);
        if (built !== null) {
          propsPayload[colName] = built;
        }
      }
    }

    const resp = await fetch(`${NOTION_API_BASE}/pages`, {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({
        parent: { database_id: cleanDbId },
        properties: propsPayload,
      }),
    });

    if (resp.ok) {
      const pageJson = (await resp.json()) as { id?: string; url?: string };
      createdPages.push({
        id: pageJson.id || "",
        url: pageJson.url || "",
        name: item.name,
      });
    } else {
      const errMsg = await readErrorMessage(resp);
      errors.push(`${item.name}: ${errMsg}`);
    }
  }

  return {
    ok: createdPages.length > 0,
    database_id: cleanDbId,
    database_title: dbTitle,
    database_url: dbUrl,
    parent_page_id: schemaRes.parent_page_id || parentPageId,
    parent_page_title: schemaRes.parent_page_title || "",
    year_month: yearMonth,
    created_new_db: Boolean(schemaRes.created_new),
    created_count: createdPages.length,
    total_items: items.length,
    pages: createdPages,
    errors,
  };
}
