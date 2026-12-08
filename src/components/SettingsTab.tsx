"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { NotionTargetItem, PublicAppConfig } from "@/lib/types";

interface SettingsTabProps {
  config: PublicAppConfig;
  setConfig: React.Dispatch<React.SetStateAction<PublicAppConfig | null>>;
  notionTargets: {
    pages: NotionTargetItem[];
    databases: NotionTargetItem[];
  };
  isTestingNotion: boolean;
  notionStatusMsg: string | null;
  notionTestedUrl: string | null;
  onSaveConfig: (updatedCfg?: Partial<PublicAppConfig>) => Promise<void>;
  onTestAndSetupNotion: () => Promise<void>;
  onRefreshNotionTargets: () => Promise<void>;
}

export function SettingsTab({
  config,
  setConfig,
  notionTargets,
  isTestingNotion,
  notionStatusMsg,
  notionTestedUrl,
  onSaveConfig,
  onTestAndSetupNotion,
  onRefreshNotionTargets,
}: SettingsTabProps) {
  const [newRuleKeyword, setNewRuleKeyword] = useState("");
  const [newRuleCategory, setNewRuleCategory] = useState(
    config.categories[0] || "食費 - 食事・外食"
  );

  return (
    <div className="space-y-6">
      {/* Section 1: Gemini AI Settings */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            Gemini API 設定
          </h2>
          <span
            className={`text-xs px-2.5 py-1 rounded-full font-medium flex items-center gap-1.5 ${
              config.gemini_api_key_configured
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {config.gemini_api_key_configured
              ? ".env の GEMINI_API_KEY 読込済み"
              : ".env に GEMINI_API_KEY 未設定"}
          </span>
        </div>

        {!config.gemini_api_key_configured && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
            APIキーは安全のためサーバー側の <code className="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300">.env</code> ファイルで管理します。<br />
            プロジェクト直下の <code className="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300">.env</code> に{" "}
            <code className="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300">GEMINI_API_KEY=AIza...</code>{" "}
            を追記し、Next.jsサーバーを再起動してください。
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={config.model_id}
            onChange={(e) => setConfig({ ...config, model_id: e.target.value })}
            className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm focus:border-indigo-500 focus:outline-none"
          >
            {config.available_models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onSaveConfig({ model_id: config.model_id })}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            モデルを保存
          </button>
        </div>
      </div>

      {/* Section 2: Notion Integration */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-400" />
              Notion 家計簿データベース連携設定
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              DBスキーマ:{" "}
              <b>
                カテゴリー | 決済日 | 品目名 | 金額 | 数量 | 決済手段 |
                決済場所 | 備考
              </b>
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshNotionTargets}
            className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            ページ一覧を再取得
          </button>
        </div>

        {/* Notion Mode Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setConfig({ ...config, notion_mode: "monthly_page" })}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
              config.notion_mode === "monthly_page"
                ? "bg-indigo-600/20 border-indigo-500 text-white"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
            }`}
          >
            <div className="text-sm font-semibold flex items-center justify-between">
              <span>📅 月別データベース自動作成モード（推奨）</span>
              {config.notion_mode === "monthly_page" && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-500 text-white">
                  選択中
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              レシートの決済日（年月）に基づき、親ページ内に{" "}
              <b>「2026年12月 家計簿」</b> のように月別データベースを自動で作成して記録します。
            </p>
          </button>

          <button
            type="button"
            onClick={() => setConfig({ ...config, notion_mode: "single_db" })}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
              config.notion_mode === "single_db"
                ? "bg-indigo-600/20 border-indigo-500 text-white"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
            }`}
          >
            <div className="text-sm font-semibold flex items-center justify-between">
              <span>🗂️ 単一データベース統合モード</span>
              {config.notion_mode === "single_db" && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-500 text-white">
                  選択中
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              指定した1つのNotionデータベースにすべての品目を記録します。
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs text-slate-300 font-medium">
                Notion Integration Token
              </label>
              {config.notion_token_from_env && (
                <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  .envから読込済
                </span>
              )}
            </div>
            <input
              type="password"
              value={config.notion_token}
              onChange={(e) =>
                setConfig({ ...config, notion_token: e.target.value })
              }
              placeholder={
                config.notion_token_configured
                  ? ".envのトークンを使用中（上書きする場合のみ入力）"
                  : "ntn_... または secret_..."
              }
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {config.notion_mode === "monthly_page" ? (
            <div className="space-y-2">
              <label className="block text-xs text-slate-300 mb-1 font-medium">
                月別DBを作成するNotion親ページ（選択またはID/リンク入力）
              </label>
              {notionTargets.pages.length > 0 && (
                <select
                  value={config.notion_parent_page_id}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      notion_parent_page_id: e.target.value,
                    })
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-indigo-500/40 text-sm text-indigo-200 focus:border-indigo-500 focus:outline-none"
                >
                  {notionTargets.pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      📄 {p.title} ({p.id.slice(0, 8)}...)
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={config.notion_parent_page_id}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    notion_parent_page_id: e.target.value,
                  })
                }
                placeholder="親ページIDまたはリンクを入力"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-300 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs text-slate-300 mb-1 font-medium">
                Notion Database（選択またはID/リンク入力）
              </label>
              {notionTargets.databases.length > 0 && (
                <select
                  value={config.notion_database_id}
                  onChange={(e) =>
                    setConfig({ ...config, notion_database_id: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-indigo-500/40 text-sm text-indigo-200 focus:border-indigo-500 focus:outline-none"
                >
                  {notionTargets.databases.map((d) => (
                    <option key={d.id} value={d.id}>
                      🗂️ {d.title} ({d.id.slice(0, 8)}...)
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={config.notion_database_id}
                onChange={(e) =>
                  setConfig({ ...config, notion_database_id: e.target.value })
                }
                placeholder="32桁のデータベースIDまたはリンク"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-300 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        {config.notion_mode === "monthly_page" &&
          config.monthly_databases &&
          Object.keys(config.monthly_databases).length > 0 && (
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1">
              <div className="font-semibold text-slate-300">
                作成・連携済みの月別家計簿データベース一覧:
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {Object.entries(config.monthly_databases).map(([ym, dbId]) => (
                  <span
                    key={ym}
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300"
                  >
                    {ym} 家計簿 (ID: {dbId.slice(0, 8)}...)
                  </span>
                ))}
              </div>
            </div>
          )}

        {notionStatusMsg && (
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-indigo-300 flex flex-wrap items-center justify-between gap-2">
            <span>{notionStatusMsg}</span>
            {notionTestedUrl && (
              <a
                href={notionTestedUrl}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 hover:underline flex items-center gap-1 shrink-0"
              >
                Notionで開く <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onSaveConfig()}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            設定を保存
          </button>
          <button
            type="button"
            onClick={onTestAndSetupNotion}
            disabled={isTestingNotion}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-sm font-medium border border-slate-700 flex items-center gap-2 cursor-pointer"
          >
            {isTestingNotion ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4 text-emerald-400" />
            )}
            {config.notion_mode === "monthly_page"
              ? "親ページ接続テスト＆今月の家計簿DBを自動作成"
              : "Notion接続テスト＆家計簿カラム自動作成"}
          </button>
        </div>
      </div>

      {/* Section 3: Keyword -> Category Rules */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <h2 className="text-base font-semibold">
          品目キーワード別カテゴリー自動分類ルール
        </h2>
        <p className="text-xs text-slate-400">
          例えば「チョコ牛乳」は「食費 - 飲料・軽食」、「おにぎり」は「食費 -
          食事・外食」のようにキーワードルールを登録すると、AI分類と合わせて優先適用されます。
        </p>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={newRuleKeyword}
            onChange={(e) => setNewRuleKeyword(e.target.value)}
            placeholder="キーワード（カンマ区切り、例: チョコ牛乳, コーヒー, お茶）"
            className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm"
          />
          <select
            value={newRuleCategory}
            onChange={(e) => setNewRuleCategory(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm"
          >
            {config.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!newRuleKeyword.trim()) return;
              const nextRules = [
                { keyword: newRuleKeyword.trim(), category: newRuleCategory },
                ...config.category_rules,
              ];
              setConfig({ ...config, category_rules: nextRules });
              onSaveConfig({ category_rules: nextRules });
              setNewRuleKeyword("");
            }}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium cursor-pointer"
          >
            ルール追加
          </button>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {config.category_rules.map((rule, rIdx) => (
            <div
              key={rIdx}
              className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
            >
              <div>
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-semibold mr-2">
                  {rule.category}
                </span>
                <span className="text-slate-300">{rule.keyword}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextRules = config.category_rules.filter(
                    (_, idx) => idx !== rIdx
                  );
                  setConfig({ ...config, category_rules: nextRules });
                  onSaveConfig({ category_rules: nextRules });
                }}
                className="text-slate-500 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
