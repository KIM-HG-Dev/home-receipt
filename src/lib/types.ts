export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  discount?: number;
  printed_amount?: number;
  tax_included?: boolean;
  tax_rate?: number;
  amount: number;
  category: string;
  note: string;
}

export interface ReceiptData {
  merchant: string;
  date: string;
  time: string;
  payment_method: string;
  tax_type?: string;
  printed_subtotal?: number;
  total_amount: number;
  items: ReceiptItem[];
  elapsed_seconds?: number;
  model_id?: string;
  raw_output?: string;
}

export interface CategoryRule {
  keyword: string;
  category: string;
}

export interface ModelOption {
  id: string;
  name: string;
}

export interface NotionPropertyMap {
  category: string;
  date: string;
  item_name: string;
  amount: string;
  quantity: string;
  payment_method: string;
  merchant: string;
  note: string;
}

export type NotionMode = "monthly_page" | "single_db";

export interface AppConfig {
  notion_token: string;
  notion_mode: NotionMode;
  notion_parent_page_id: string;
  notion_database_id: string;
  monthly_databases: Record<string, string>;
  model_id: string;
  available_models: ModelOption[];
  categories: string[];
  category_rules: CategoryRule[];
  notion_property_map: NotionPropertyMap;
}

export interface PublicAppConfig extends Omit<AppConfig, "notion_token"> {
  notion_token: string;
  notion_token_from_env: boolean;
  notion_token_configured: boolean;
  gemini_api_key_configured: boolean;
  auth_enabled: boolean;
}

export interface NotionCreatedPage {
  id: string;
  url: string;
  name: string;
}

export interface HistoryEntry {
  id: string;
  created_at: string;
  merchant: string;
  date: string;
  payment_method: string;
  total_amount: number;
  items: ReceiptItem[];
  notion_saved: boolean;
  notion_count: number;
  notion_pages?: NotionCreatedPage[];
  database_title?: string;
  database_url?: string;
}

export interface NotionTargetItem {
  id: string;
  title: string;
  url: string;
  parent_type: string;
}

export interface NotionSaveResult {
  ok: boolean;
  error?: string;
  database_id?: string;
  database_title?: string;
  database_url?: string;
  parent_page_id?: string;
  parent_page_title?: string;
  year_month?: string;
  created_new_db?: boolean;
  created_count?: number;
  total_items?: number;
  pages?: NotionCreatedPage[];
  errors?: string[];
}
