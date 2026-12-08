"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Camera,
  Database,
  History,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  QrCode,
  Receipt,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { HistoryTab } from "@/components/HistoryTab";
import { SettingsTab } from "@/components/SettingsTab";
import {
  ToastContainer,
  type ToastItem,
  type ToastType,
} from "@/components/ToastContainer";
import {
  generateSampleReceiptFile,
  optimizeReceiptImage,
} from "@/lib/image-utils";
import type {
  HistoryEntry,
  NotionTargetItem,
  PublicAppConfig,
  ReceiptData,
  ReceiptItem,
} from "@/lib/types";

export default function HomeReceiptApp() {
  const [activeTab, setActiveTab] = useState<"scan" | "history" | "settings">(
    "scan"
  );
  const [localIp, setLocalIp] = useState<string>("127.0.0.1");
  const [config, setConfig] = useState<PublicAppConfig | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [notionTargets, setNotionTargets] = useState<{
    pages: NotionTargetItem[];
    databases: NotionTargetItem[];
  }>({ pages: [], databases: [] });

  // Upload & OCR states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [autoAnalyzeOnUpload, setAutoAnalyzeOnUpload] = useState<boolean>(true);
  const [autoSaveNotion, setAutoSaveNotion] = useState<boolean>(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // Toast & UI states
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  // Notion states
  const [isSavingNotion, setIsSavingNotion] = useState<boolean>(false);
  const [isTestingNotion, setIsTestingNotion] = useState<boolean>(false);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      type: ToastType,
      message: string,
      options?: { actionLabel?: string; actionHref?: string; durationMs?: number }
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: ToastItem = {
        id,
        type,
        message,
        actionLabel: options?.actionLabel,
        actionHref: options?.actionHref,
      };
      setToasts((prev) => [...prev.slice(-3), item]);

      const duration =
        options?.durationMs ??
        (options?.actionHref ? 8000 : type === "error" ? 6500 : 4500);
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const safeParseJson = async (res: Response) => {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(
        `サーバー応答エラー (HTTP ${res.status}): ${text.slice(0, 140) || "通信エラー"}`
      );
    }
  };

  const fetchNotionTargets = useCallback(async () => {
    try {
      const res = await fetch("/api/notion/targets");
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          setNotionTargets({
            pages: data.pages || [],
            databases: data.databases || [],
          });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchInitialData = useCallback(async () => {
    try {
      const [cfgRes, histRes] = await Promise.all([
        fetch("/api/config"),
        fetch("/api/history"),
      ]);
      if (cfgRes.ok) {
        const cData = await cfgRes.json();
        setConfig(cData.config);
        setLocalIp(cData.local_ip || "127.0.0.1");
      }
      if (histRes.ok) {
        const hData = await histRes.json();
        setHistory(hData.history || []);
      }
      fetchNotionTargets();
    } catch {
      // ignore
    }
  }, [fetchNotionTargets]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  // Cleanup preview object URL
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const resetScanState = useCallback(() => {
    setSelectedFile(null);
    setPreviewUrl((prev) => {
      if (prev && prev.startsWith("blob:")) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setReceipt(null);
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleRunOCR = useCallback(
    async (fileToAnalyze?: File) => {
      const targetFile = fileToAnalyze || selectedFile;
      if (!targetFile) {
        showToast("error", "先にレシートの写真を撮影するか選択してください。");
        return;
      }

      setIsAnalyzing(true);

      try {
        const optimizedFile = await optimizeReceiptImage(targetFile);
        const formData = new FormData();
        formData.append("file", optimizedFile);
        formData.append("auto_save_notion", String(autoSaveNotion));
        if (config?.model_id) {
          formData.append("model_id", config.model_id);
        }

        const res = await fetch("/api/ocr", {
          method: "POST",
          body: formData,
        });
        const data = await safeParseJson(res);
        if (!res.ok || !data.ok) {
          throw new Error(
            data.error || "Gemini APIによるOCR解析に失敗しました。"
          );
        }

        if (data.notion_result?.ok) {
          resetScanState();
          const notionUrl =
            data.notion_result.database_url ||
            data.notion_result.pages?.[0]?.url ||
            undefined;
          showToast(
            "success",
            `レシート解析＆Notion家計簿（${data.notion_result.database_title || "Notion"} · ${data.notion_result.created_count}行）への自動記録が完了しました！`,
            notionUrl
              ? { actionLabel: "Notionで開く", actionHref: notionUrl }
              : undefined
          );
          fetchInitialData();
        } else if (data.notion_result && !data.notion_result.ok) {
          setReceipt(data.receipt);
          showToast(
            "info",
            `レシート解析完了！（${data.receipt.items.length}品目 · ${data.receipt.elapsed_seconds}秒）`
          );
          showToast(
            "error",
            `Notion自動保存に失敗しました: ${data.notion_result.error || "設定を確認してください"}`
          );
        } else {
          setReceipt(data.receipt);
          showToast(
            "success",
            `Gemini解析完了！（${data.receipt.items.length}品目抽出 · ${data.receipt.elapsed_seconds}秒）内容を確認してNotionへ保存してください。`
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "OCR解析に失敗しました。";
        showToast("error", message);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [
      selectedFile,
      autoSaveNotion,
      config?.model_id,
      fetchInitialData,
      resetScanState,
      showToast,
    ]
  );

  const handleSelectFile = useCallback(
    async (file: File) => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
      const url = URL.createObjectURL(file);
      setSelectedFile(file);
      setPreviewUrl(url);
      setActiveTab("scan");

      if (autoAnalyzeOnUpload) {
        await handleRunOCR(file);
      }
    },
    [previewUrl, autoAnalyzeOnUpload, handleRunOCR]
  );

  // Support Ctrl+V image paste anywhere on scan tab
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (activeTab !== "scan" || isAnalyzing) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleSelectFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [activeTab, isAnalyzing, handleSelectFile]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleSelectFile(file);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      handleSelectFile(file);
    }
  };

  const handleGenerateSample = async () => {
    try {
      const sampleFile = await generateSampleReceiptFile();
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
      setSelectedFile(sampleFile);
      setPreviewUrl(URL.createObjectURL(sampleFile));
      showToast(
        "info",
        "テスト用の日本語レシート画像を生成しました。「Gemini AIでレシート解析」を押してください！"
      );
    } catch {
      showToast("error", "サンプルレシートの生成に失敗しました。");
    }
  };

  const updateItemField = (
    index: number,
    field: keyof ReceiptItem,
    value: string | number
  ) => {
    if (!receipt) return;
    const updatedItems = [...receipt.items];
    const item = { ...updatedItems[index], [field]: value };

    if (field === "quantity" || field === "unit_price") {
      const q = Number(field === "quantity" ? value : item.quantity) || 0;
      const u = Number(field === "unit_price" ? value : item.unit_price) || 0;
      item.amount = q * u;
    }

    updatedItems[index] = item;
    const newTotal = updatedItems.reduce(
      (acc, cur) => acc + (Number(cur.amount) || 0),
      0
    );
    setReceipt({
      ...receipt,
      items: updatedItems,
      total_amount: newTotal,
    });
  };

  const addEmptyItem = () => {
    if (!receipt) return;
    const newItem: ReceiptItem = {
      id: `item-${Date.now()}`,
      name: "新規品目",
      quantity: 1,
      unit_price: 0,
      amount: 0,
      category: config?.categories?.[0] || "その他",
      note: "",
    };
    setReceipt({
      ...receipt,
      items: [...receipt.items, newItem],
    });
  };

  const removeItem = (index: number) => {
    if (!receipt) return;
    const updatedItems = receipt.items.filter((_, i) => i !== index);
    const newTotal = updatedItems.reduce(
      (acc, cur) => acc + (Number(cur.amount) || 0),
      0
    );
    setReceipt({
      ...receipt,
      items: updatedItems,
      total_amount: newTotal,
    });
  };

  const handleSaveToNotion = async () => {
    if (!receipt || !config) return;
    const isMonthly = config.notion_mode === "monthly_page";
    const hasTarget = isMonthly
      ? Boolean(config.notion_parent_page_id)
      : Boolean(config.notion_database_id);
    const hasToken =
      Boolean(config.notion_token.trim()) || config.notion_token_configured;

    if (!hasToken || !hasTarget) {
      showToast(
        "error",
        isMonthly
          ? "Notion連携設定（Tokenおよび親ページID）が必要です。[設定]タブまたは .env を確認してください。"
          : "Notion連携設定（TokenおよびDatabase ID）が必要です。[設定]タブまたは .env を確認してください。"
      );
      setActiveTab("settings");
      return;
    }

    setIsSavingNotion(true);

    try {
      const res = await fetch("/api/notion/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...receipt,
          notion_token: config.notion_token || undefined,
          notion_mode: config.notion_mode,
          notion_parent_page_id: config.notion_parent_page_id,
          notion_database_id: config.notion_database_id,
        }),
      });
      const data = await safeParseJson(res);
      if (!data.ok) {
        const errDetail =
          data.notion_result?.error ||
          (data.notion_result?.errors || []).join(", ") ||
          "Notionへの保存に失敗しました。";
        throw new Error(errDetail);
      }

      const dbTitle = data.notion_result.database_title
        ? `「${data.notion_result.database_title}」`
        : "Notion家計簿";
      const parentTitle = data.notion_result.parent_page_title
        ? `（親ページ: ${data.notion_result.parent_page_title}）`
        : "";
      const newDbNotice = data.notion_result.created_new_db
        ? " ✨該当月のDBを新規作成しました！"
        : "";

      resetScanState();
      const notionUrl =
        data.notion_result.database_url ||
        data.notion_result.pages?.[0]?.url ||
        undefined;
      showToast(
        "success",
        `${dbTitle}${parentTitle} に合計 ${data.notion_result.created_count} 件の品目行を記録しました！${newDbNotice}`,
        notionUrl
          ? { actionLabel: "Notionで開く", actionHref: notionUrl }
          : undefined
      );
      fetchInitialData();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Notion保存中にエラーが発生しました";
      showToast("error", message);
    } finally {
      setIsSavingNotion(false);
    }
  };

  const handleSaveConfig = async (updatedCfg?: Partial<PublicAppConfig>) => {
    if (!config) return;
    const payload = updatedCfg ? { ...config, ...updatedCfg } : config;
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await safeParseJson(res);
      if (data.ok) {
        setConfig(data.config);
        showToast("success", "設定を保存しました。");
        fetchNotionTargets();
      } else {
        showToast("error", data.error || "設定の保存に失敗しました。");
      }
    } catch {
      showToast("error", "設定の保存に失敗しました。");
    }
  };

  const handleTestAndSetupNotion = async () => {
    if (!config) return;
    const isMonthly = config.notion_mode === "monthly_page";
    const hasToken =
      Boolean(config.notion_token.trim()) || config.notion_token_configured;

    if (!hasToken) {
      showToast(
        "error",
        "Notion Integration Tokenを入力するか .env に設定してください。"
      );
      return;
    }
    if (isMonthly && !config.notion_parent_page_id) {
      showToast(
        "error",
        "月別データベースを作成するNotion親ページID（またはリンク）を入力してください。"
      );
      return;
    }
    if (!isMonthly && !config.notion_database_id) {
      showToast(
        "error",
        "Notion Database ID（またはリンク）を入力してください。"
      );
      return;
    }

    setIsTestingNotion(true);
    try {
      const res = await fetch("/api/notion/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notion_token: config.notion_token || undefined,
          notion_mode: config.notion_mode,
          notion_parent_page_id: config.notion_parent_page_id,
          notion_database_id: config.notion_database_id,
          auto_setup_schema: true,
        }),
      });
      const data = await safeParseJson(res);
      if (data.ok) {
        const cols = Object.keys(data.properties || {}).join(" | ");
        const createdBadge = data.created_new
          ? "新規DB作成完了"
          : "既存DB確認＆スキーマ同期完了";
        showToast(
          "success",
          `接続成功！ [${data.title}] （${createdBadge} · スキーマ: ${cols}）`,
          data.url
            ? { actionLabel: "Notionで開く", actionHref: data.url }
            : undefined
        );
        fetchInitialData();
      } else {
        showToast("error", `Notion接続失敗: ${data.error}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "通信エラー";
      showToast("error", `Notion接続エラー: ${message}`);
    } finally {
      setIsTestingNotion(false);
    }
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      const res = await fetch(`/api/history?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const data = await res.json();
        setHistory(data.history || []);
        showToast("info", "履歴を削除しました。");
      }
    } catch {
      showToast("error", "履歴の削除に失敗しました。");
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  };

  const mobileConnectUrl =
    typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
      ? window.location.origin
      : `http://${localIp}:${typeof window !== "undefined" && window.location.port ? window.location.port : "3000"}`;

  const notionReady = Boolean(
    config?.notion_token_configured &&
      (config.notion_mode === "monthly_page"
        ? config.notion_parent_page_id
        : config.notion_database_id)
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Receipt className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight flex items-center gap-2">
                レシートAI家計簿
                <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-medium">
                  Gemini × Notion
                </span>
              </h1>
              <p className="text-xs text-slate-400">
                レシート写真をアップロードして品目別に自動解析・Notion家計簿へ記録
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowQrModal((v) => !v)}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-indigo-300 border border-slate-700 font-medium transition cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              スマホで開く
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border font-medium transition cursor-pointer ${
                config?.gemini_api_key_configured
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-300"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              {config?.gemini_api_key_configured
                ? config.model_id
                : ".env APIキー未設定"}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className={`hidden sm:flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border font-medium transition cursor-pointer ${
                notionReady
                  ? "bg-indigo-500/10 border-indigo-500/30 text-indigo-300"
                  : "bg-slate-900 border-slate-800 text-slate-400"
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              {notionReady ? "Notion連携済" : "Notion未設定"}
            </button>

            {config?.auth_enabled && (
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-slate-900 hover:bg-rose-500/15 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-500/40 font-medium transition cursor-pointer"
                title="ログアウト"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                ログアウト
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-6xl mx-auto px-4 flex gap-1 overflow-x-auto border-t border-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab("scan")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "scan"
                ? "border-indigo-500 text-indigo-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Camera className="w-4 h-4" />
            スキャン・Notion保存
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "history"
                ? "border-indigo-500 text-indigo-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <History className="w-4 h-4" />
            履歴 ({history.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "settings"
                ? "border-indigo-500 text-indigo-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Settings className="w-4 h-4" />
            Notion・AI設定
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {/* Optional QR Modal Banner */}
        {showQrModal && (
          <div className="mb-6 p-5 rounded-2xl bg-indigo-950/40 border border-indigo-500/40 flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-indigo-300 font-bold text-base">
                <Smartphone className="w-5 h-5" />
                <span>スマートフォンから直接アクセス</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                同じWi-Fi内のスマホカメラで右のQRコードを読み取ると、スマホブラウザから直接レシートを撮影してGemini解析＆Notion保存まで完結できます。
              </p>
              <div className="text-xs font-mono text-indigo-300 bg-slate-950/80 px-3 py-1.5 rounded-lg inline-block border border-slate-800">
                {mobileConnectUrl}
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-2xl shrink-0 shadow-lg">
              <QRCodeSVG value={mobileConnectUrl} size={132} />
            </div>
          </div>
        )}

        {/* Missing GEMINI_API_KEY quick banner */}
        {config && !config.gemini_api_key_configured && (
          <div className="mb-5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed flex-1">
              <b className="text-amber-300">GEMINI_API_KEY が未設定です。</b>{" "}
              プロジェクトフォルダの <code className="px-1 py-0.5 rounded bg-slate-950">.env</code>{" "}
              に <code className="px-1 py-0.5 rounded bg-slate-950">GEMINI_API_KEY=あなたのAPIキー</code>{" "}
              を保存してサーバーを再起動してください。
            </div>
          </div>
        )}

        {/* TAB 1: SCAN & SAVE */}
        {activeTab === "scan" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Photo Upload & Preview */}
            <div className="lg:col-span-4 space-y-4">
              <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold flex items-center gap-2">
                    <Camera className="w-4 h-4 text-indigo-400" />
                    レシート写真アップロード
                  </h2>
                  <button
                    type="button"
                    onClick={handleGenerateSample}
                    className="text-xs text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
                  >
                    サンプル生成
                  </button>
                </div>

                {/* Hidden inputs for Camera & File Picker */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileInputChange}
                  className="hidden"
                />

                {/* Drag & Drop / Preview Area */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                >
                  {previewUrl ? (
                    <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950 max-h-[460px] flex items-center justify-center">
                      <img
                        src={previewUrl}
                        alt="Receipt Preview"
                        className="max-h-[440px] w-auto object-contain"
                      />
                      {isAnalyzing && (
                        <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center gap-3 p-6 text-center">
                          <Loader2 className="w-10 h-10 text-indigo-400 animate-spin" />
                          <div className="text-sm font-bold text-white">
                            Gemini AIでレシートを解析中...
                          </div>
                          <div className="text-xs text-indigo-300">
                            品目・割引・内税/外税・カテゴリーを自動抽出しています
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition space-y-2.5 ${
                        isDragging
                          ? "border-indigo-400 bg-indigo-500/10"
                          : "border-slate-800 hover:border-indigo-500/50 bg-slate-950/40"
                      }`}
                    >
                      <Upload className="w-9 h-9 text-indigo-400/80 mx-auto" />
                      <p className="text-xs text-slate-200 font-medium">
                        レシート画像をドラッグ＆ドロップ、またはクリックして選択
                      </p>
                      <p className="text-[11px] text-slate-500">
                        スマホ撮影 / PNG・JPG・WEBP / Ctrl+V 貼り付け対応
                      </p>
                    </div>
                  )}
                </div>

                {/* Camera & Gallery Action Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={isAnalyzing}
                    className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/20 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    カメラで撮影
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isAnalyzing}
                    className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-200 border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-indigo-400" />
                    写真を選択
                  </button>
                </div>

                {/* Options */}
                <div className="space-y-2 pt-1 border-t border-slate-800/80 text-xs text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoAnalyzeOnUpload}
                      onChange={(e) => setAutoAnalyzeOnUpload(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 accent-indigo-500"
                    />
                    <span>写真選択・撮影後すぐに自動解析する</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoSaveNotion}
                      onChange={(e) => setAutoSaveNotion(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 accent-emerald-500"
                    />
                    <span>解析完了後に自動でNotionへ保存する</span>
                  </label>
                </div>

                {/* Manual Analyze / Re-analyze Button */}
                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => handleRunOCR()}
                    disabled={isAnalyzing}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-semibold text-white flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Gemini APIで解析中...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {receipt
                            ? "Gemini AIで再解析する"
                            : "Gemini AIでレシート解析を開始"}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Right Column: Extracted Item-by-Item Table & Notion Sync */}
            <div className="lg:col-span-8 space-y-4">
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold flex items-center gap-2">
                      <Database className="w-4 h-4 text-indigo-400" />
                      品目別カテゴリー分類＆Notion家計簿（確認・編集）
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      スキーマ:{" "}
                      <b>
                        カテゴリー | 決済日 | 品目名 | 金額 | 数量 | 決済手段 |
                        決済場所 | 備考
                      </b>
                    </p>
                  </div>
                  {receipt && (
                    <button
                      type="button"
                      onClick={addEmptyItem}
                      className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      品目行を追加
                    </button>
                  )}
                </div>

                {!receipt ? (
                  <div className="py-16 px-6 text-center space-y-4 border border-dashed border-slate-800 rounded-xl">
                    {isAnalyzing ? (
                      <div className="max-w-md mx-auto space-y-3">
                        <Loader2 className="w-10 h-10 text-indigo-400 mx-auto animate-spin" />
                        <div className="text-sm font-bold text-indigo-300">
                          {config?.model_id || "Gemini"} でレシートを解析中...
                        </div>
                        <div className="text-xs text-slate-400">
                          店舗名・決済日・各品目の金額・割引・内税/外税・カテゴリーを抽出しています
                        </div>
                      </div>
                    ) : (
                      <>
                        <Sparkles className="w-10 h-10 text-slate-600 mx-auto" />
                        <div className="text-sm text-slate-400">
                          レシート写真をアップロードすると、ここに品目別の一覧が表示されます。
                        </div>
                        <p className="text-xs text-slate-500">
                          内容を確認・修正したあと、ワンクリックでNotion家計簿データベースに記録できます。
                        </p>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Tax Type & Model Info Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {receipt.tax_type && (
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              receipt.tax_type === "外税"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                            }`}
                          >
                            {receipt.tax_type === "外税"
                              ? "外税（税抜表記 → 税込へ自動換算済）"
                              : "内税（税込表記）"}
                          </span>
                        )}
                        <span className="text-slate-300">
                          {receipt.tax_type === "外税"
                            ? `印字小計(税抜): ¥${(receipt.printed_subtotal || 0).toLocaleString("ja-JP")} → 税込合計: ¥${receipt.total_amount.toLocaleString("ja-JP")}`
                            : "各品目の金額は消費税込み（内税）です"}
                        </span>
                      </div>
                      {receipt.model_id && (
                        <span className="text-[11px] text-indigo-300 font-mono">
                          {receipt.model_id}
                          {receipt.elapsed_seconds
                            ? ` · ${receipt.elapsed_seconds}秒`
                            : ""}
                        </span>
                      )}
                    </div>

                    {/* Receipt Header Summary Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          決済場所（店舗名）
                        </label>
                        <input
                          type="text"
                          value={receipt.merchant}
                          onChange={(e) =>
                            setReceipt({ ...receipt, merchant: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          決済日
                        </label>
                        <input
                          type="date"
                          value={receipt.date}
                          onChange={(e) =>
                            setReceipt({ ...receipt, date: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          決済手段
                        </label>
                        <select
                          value={receipt.payment_method}
                          onChange={(e) =>
                            setReceipt({
                              ...receipt,
                              payment_method: e.target.value,
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="カード">カード</option>
                          <option value="現金">現金</option>
                          <option value="電子マネー・QR決済">
                            電子マネー・QR決済
                          </option>
                          <option value="その他">その他</option>
                        </select>
                      </div>
                    </div>

                    {/* Items List */}
                    <div className="space-y-2.5">
                      {receipt.items.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 hover:border-slate-700 transition space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                              #{idx + 1}
                            </span>
                            {item.tax_rate !== undefined && (
                              <span
                                className={`text-[11px] px-1.5 py-0.5 rounded font-medium ${
                                  item.tax_included === false
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-slate-800 text-slate-400"
                                }`}
                              >
                                {item.tax_included === false
                                  ? `外税${item.tax_rate}%→税込`
                                  : `内税${item.tax_rate}%`}
                              </span>
                            )}
                            <select
                              value={item.category}
                              onChange={(e) =>
                                updateItemField(idx, "category", e.target.value)
                              }
                              className="px-3 py-1.5 rounded-lg bg-indigo-950/60 border border-indigo-500/40 text-indigo-200 text-xs font-medium focus:border-indigo-400 focus:outline-none"
                            >
                              {(config?.categories || []).map((cat) => (
                                <option
                                  key={cat}
                                  value={cat}
                                  className="bg-slate-900 text-slate-100"
                                >
                                  {cat}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) =>
                                updateItemField(idx, "name", e.target.value)
                              }
                              placeholder="品目名"
                              className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => removeItem(idx)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                              title="品目を削除"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 items-center text-xs">
                            <div>
                              <span className="text-slate-400 block mb-0.5">
                                金額 (税込)
                              </span>
                              <input
                                type="number"
                                value={item.amount}
                                onChange={(e) =>
                                  updateItemField(
                                    idx,
                                    "amount",
                                    Number(e.target.value)
                                  )
                                }
                                className="w-full px-2.5 py-1 rounded bg-slate-900 border border-indigo-500/40 text-indigo-300 font-semibold"
                              />
                            </div>
                            <div>
                              <span className="text-slate-400 block mb-0.5">
                                数量
                              </span>
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) =>
                                  updateItemField(
                                    idx,
                                    "quantity",
                                    Number(e.target.value)
                                  )
                                }
                                className="w-full px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200"
                              />
                            </div>
                            <div>
                              <span className="text-slate-400 block mb-0.5">
                                単価
                              </span>
                              <input
                                type="number"
                                value={item.unit_price}
                                onChange={(e) =>
                                  updateItemField(
                                    idx,
                                    "unit_price",
                                    Number(e.target.value)
                                  )
                                }
                                className="w-full px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-200"
                              />
                            </div>
                            <div className="col-span-3 sm:col-span-1">
                              <span className="text-slate-400 block mb-0.5">
                                備考 (割引・税メモ)
                              </span>
                              <input
                                type="text"
                                value={item.note}
                                onChange={(e) =>
                                  updateItemField(idx, "note", e.target.value)
                                }
                                placeholder="メモ・割引など"
                                className="w-full px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Total & Save to Notion Bar */}
                    <div className="p-4 rounded-xl bg-indigo-950/30 border border-indigo-500/30 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-indigo-300">
                          合計 {receipt.items.length} 品目行 · 最終合計金額
                        </div>
                        <div className="text-2xl font-bold text-white">
                          ¥{receipt.total_amount.toLocaleString("ja-JP")}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleSaveToNotion}
                        disabled={isSavingNotion || receipt.items.length === 0}
                        className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition cursor-pointer"
                      >
                        {isSavingNotion ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>Notion家計簿に記録中...</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-5 h-5" />
                            <span>
                              Notion家計簿に品目別保存 ({receipt.items.length}
                              行)
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: HISTORY */}
        {activeTab === "history" && (
          <HistoryTab history={history} onDeleteEntry={handleDeleteHistory} />
        )}

        {/* TAB 3: SETTINGS */}
        {activeTab === "settings" && config && (
          <SettingsTab
            config={config}
            setConfig={setConfig}
            notionTargets={notionTargets}
            isTestingNotion={isTestingNotion}
            onSaveConfig={handleSaveConfig}
            onTestAndSetupNotion={handleTestAndSetupNotion}
            onRefreshNotionTargets={fetchNotionTargets}
          />
        )}
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
