import fs from "fs";
import os from "os";
import path from "path";
import { isAuthEnabled } from "./auth";
import type {
  AppConfig,
  CategoryRule,
  HistoryEntry,
  ModelOption,
  NotionMode,
  NotionPropertyMap,
  PublicAppConfig,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const HISTORY_FILE = path.join(DATA_DIR, "history.json");

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export const AVAILABLE_MODELS: ModelOption[] = [
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash (推奨 - 高速・高精度・無料枠対応)",
  },
  {
    id: "gemini-3.6-flash",
    name: "Gemini 3.6 Flash (安定版 Flash モデル)",
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite (超高速・軽量モデル)",
  },
  {
    id: "gemini-2.5-flash",
    name: "Gemini 2.5 Flash (互換モデル)",
  },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen (高効率・上位モデル)",
  },
];

export function normalizeModelId(modelId?: string): string {
  const trimmed = (modelId || "").trim();
  return trimmed || DEFAULT_GEMINI_MODEL;
}

export const DEFAULT_CATEGORIES: string[] = [
  "食費 - 食事・外食",
  "食費 - 飲料・軽食",
  "食費 - お菓子・デザート",
  "食費 - 食材・スーパー",
  "日用品・生活雑貨",
  "医療・健康",
  "交通・車両",
  "交際・酒類",
  "教養・文具・娯楽",
  "衣服・美容",
  "その他",
];

export const DEFAULT_CATEGORY_RULES: CategoryRule[] = [
  {
    keyword:
      "チョコ牛乳, 牛乳, 乳業, コーヒー, マウントレーニア, アメリカーノ, ラテ, お茶, 緑茶, コーラ, サイダー, 水, ジュース, 초코우유, 우유, 커피",
    category: "食費 - 飲料・軽食",
  },
  {
    keyword:
      "おにぎり, 弁当, サンドイッチ, ハンバーガー, ラーメン, カップ麺, うどん, 定食, 牛丼, カレー, 삼각김밥, 도시락, 샌드위치, 라면",
    category: "食費 - 食事・外食",
  },
  {
    keyword:
      "お菓子, スナック, ポテトチップス, チョコレート, ガーナ, ゼリー, アイス, 食パン, 菓子パン, ケーキ, デザート, 과자, 초콜릿",
    category: "食費 - お菓子・デザート",
  },
  {
    keyword:
      "豚肉, 牛肉, 鶏肉, 合挽, ミンチ, 卵, 豆腐, もやし, 玉ねぎ, ネギ, りんご, バナナ, 米, キムチ, 野菜, 精肉, 鮮魚, 계란, 두부, 채소",
    category: "食費 - 食材・スーパー",
  },
  {
    keyword:
      "マミーポコ, おむつ, パンツ, 歯磨き粉, 歯ブラシ, シャンプー, ティッシュ, ウェットティッシュ, 洗剤, 柔軟剤, ゴミ袋, 電池, カミソリ, 물티슈, 휴지, 세제, 종량제봉투",
    category: "日用品・生活雑貨",
  },
  {
    keyword:
      "薬, 鎮痛剤, 絆創膏, 胃薬, 風邪薬, ビタミン, マスク, 薬局, 病院, 약, 밴드, 마스크",
    category: "医療・健康",
  },
  {
    keyword:
      "タクシー, バス, 電車, 地下鉄, ガソリン, 駐車, 高速道路, Suica, PASMO, 택시, 버스, 지하철",
    category: "交通・車両",
  },
  {
    keyword:
      "焼酎, ビール, ワイン, ハイボール, チューハイ, おつまみ, 居酒屋, 맥주, 소주",
    category: "交際・酒類",
  },
  {
    keyword:
      "ノート, ボールペン, 充電器, ケーブル, ダイソー, 文房具, 本, 書籍, 문구, 책, 충전기",
    category: "教養・文具・娯楽",
  },
];

export const DEFAULT_PROPERTY_MAP: NotionPropertyMap = {
  category: "カテゴリー",
  date: "決済日",
  item_name: "品目名",
  amount: "金額",
  quantity: "数量",
  payment_method: "決済手段",
  merchant: "決済場所",
  note: "備考",
};

// In-memory fallback for read-only environments
let memoryConfigOverrides: Partial<AppConfig> = {};
let memoryHistory: HistoryEntry[] = [];

function ensureDataDir(): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

export function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || "").trim();
}

export function getLocalIp(): string {
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      const list = nets[name];
      if (!list) continue;
      for (const net of list) {
        if (net.family === "IPv4" && !net.internal) {
          return net.address;
        }
      }
    }
  } catch {
    // ignore
  }
  return "127.0.0.1";
}

function getEnvDefaultConfig(): AppConfig {
  const envMode =
    process.env.NOTION_MODE === "single_db" ? "single_db" : "monthly_page";
  return {
    notion_token: (process.env.NOTION_TOKEN || "").trim(),
    notion_mode: envMode as NotionMode,
    notion_parent_page_id: (process.env.NOTION_PARENT_PAGE_ID || "").trim(),
    notion_database_id: (process.env.NOTION_DATABASE_ID || "").trim(),
    monthly_databases: {},
    model_id: normalizeModelId(process.env.GEMINI_MODEL),
    available_models: AVAILABLE_MODELS,
    categories: [...DEFAULT_CATEGORIES],
    category_rules: DEFAULT_CATEGORY_RULES.map((r) => ({ ...r })),
    notion_property_map: { ...DEFAULT_PROPERTY_MAP },
  };
}

export function loadConfig(): AppConfig {
  const base = getEnvDefaultConfig();
  let saved: Partial<AppConfig> = {};

  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, "utf-8");
      saved = JSON.parse(raw) as Partial<AppConfig>;
    } else {
      saved = memoryConfigOverrides;
    }
  } catch {
    saved = memoryConfigOverrides;
  }

  return {
    ...base,
    ...saved,
    // Keep env token as fallback if saved token is empty
    notion_token: saved.notion_token?.trim() || base.notion_token,
    notion_parent_page_id:
      saved.notion_parent_page_id !== undefined
        ? saved.notion_parent_page_id
        : base.notion_parent_page_id,
    notion_database_id:
      saved.notion_database_id !== undefined
        ? saved.notion_database_id
        : base.notion_database_id,
    model_id: normalizeModelId(saved.model_id || base.model_id),
    available_models: AVAILABLE_MODELS,
    notion_property_map: {
      ...DEFAULT_PROPERTY_MAP,
      ...(saved.notion_property_map || {}),
    },
  };
}

export function saveConfig(updates: Partial<AppConfig>): AppConfig {
  const current = loadConfig();
  const next: AppConfig = {
    ...current,
    ...updates,
    model_id: normalizeModelId(updates.model_id || current.model_id),
    available_models: AVAILABLE_MODELS,
  };

  // If client sends empty notion_token while env has one, keep current token
  if (updates.notion_token === "" && process.env.NOTION_TOKEN) {
    next.notion_token = process.env.NOTION_TOKEN.trim();
  }

  // Persist overrides (don't duplicate env token unless user explicitly entered a different one)
  const toPersist: Partial<AppConfig> = {
    notion_mode: next.notion_mode,
    notion_parent_page_id: next.notion_parent_page_id,
    notion_database_id: next.notion_database_id,
    monthly_databases: next.monthly_databases,
    model_id: next.model_id,
    categories: next.categories,
    category_rules: next.category_rules,
    notion_property_map: next.notion_property_map,
  };

  const envToken = (process.env.NOTION_TOKEN || "").trim();
  if (next.notion_token && next.notion_token !== envToken) {
    toPersist.notion_token = next.notion_token;
  }

  memoryConfigOverrides = toPersist;

  if (ensureDataDir()) {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(toPersist, null, 2), "utf-8");
    } catch {
      // ignore read-only errors
    }
  }

  return next;
}

export function toPublicConfig(cfg: AppConfig): PublicAppConfig {
  const envToken = (process.env.NOTION_TOKEN || "").trim();
  const hasToken = Boolean(cfg.notion_token);
  const isFromEnv = Boolean(envToken && cfg.notion_token === envToken);

  return {
    ...cfg,
    // Do not expose raw env token to browser; return empty string with configured flags
    notion_token: isFromEnv ? "" : cfg.notion_token,
    notion_token_from_env: isFromEnv,
    notion_token_configured: hasToken,
    gemini_api_key_configured: Boolean(getGeminiApiKey()),
    auth_enabled: isAuthEnabled(),
  };
}

export function loadHistory(): HistoryEntry[] {
  try {
    if (fs.existsSync(HISTORY_FILE)) {
      const raw = fs.readFileSync(HISTORY_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as HistoryEntry[];
      }
    }
  } catch {
    // ignore
  }
  return memoryHistory;
}

export function addHistory(entry: HistoryEntry): HistoryEntry[] {
  const history = loadHistory();
  const next = [entry, ...history].slice(0, 100);
  memoryHistory = next;

  if (ensureDataDir()) {
    try {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(next, null, 2), "utf-8");
    } catch {
      // ignore
    }
  }
  return next;
}

export function deleteHistoryEntry(id?: string): HistoryEntry[] {
  const history = loadHistory();
  const next = id ? history.filter((item) => item.id !== id) : [];
  memoryHistory = next;

  if (ensureDataDir()) {
    try {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(next, null, 2), "utf-8");
    } catch {
      // ignore
    }
  }
  return next;
}
