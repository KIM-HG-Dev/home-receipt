"use client";

import React from "react";
import { ExternalLink, History, Trash2 } from "lucide-react";
import type { HistoryEntry } from "@/lib/types";

interface HistoryTabProps {
  history: HistoryEntry[];
  onDeleteEntry: (id: string) => void;
}

export function HistoryTab({ history, onDeleteEntry }: HistoryTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold flex items-center gap-2">
          <History className="w-4 h-4 text-indigo-400" />
          最近のレシート処理履歴
        </h2>
        <span className="text-xs text-slate-400">全 {history.length} 件</span>
      </div>

      {history.length === 0 ? (
        <div className="p-12 rounded-2xl bg-slate-900/60 border border-slate-800 text-center text-sm text-slate-400">
          まだ保存されたレシート履歴はありません。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {history.map((entry) => (
            <div
              key={entry.id}
              className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-100">
                    {entry.merchant}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {entry.date} · {entry.payment_method}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-indigo-400">
                    ¥{Number(entry.total_amount).toLocaleString("ja-JP")}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    title="履歴から削除"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1 text-xs border-t border-slate-800 pt-2">
                {entry.items.map((it, idx) => (
                  <div
                    key={it.id || idx}
                    className="flex justify-between gap-2 text-slate-300"
                  >
                    <span className="truncate">
                      •{" "}
                      <span className="text-indigo-400">[{it.category}]</span>{" "}
                      {it.name}
                    </span>
                    <span className="shrink-0">
                      ¥{Number(it.amount).toLocaleString("ja-JP")}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-emerald-400">
                  {entry.database_title ? `${entry.database_title} · ` : ""}
                  Notionに{entry.notion_count}行保存済み
                </span>
                {(entry.database_url || entry.notion_pages?.[0]?.url) && (
                  <a
                    href={entry.database_url || entry.notion_pages?.[0]?.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-400 hover:underline flex items-center gap-1"
                  >
                    Notionで開く <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
