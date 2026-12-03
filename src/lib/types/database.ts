export type ChannelStatus = "active" | "paused" | "archived" | "available";
export type PlatformType = "instagram" | "tiktok" | "youtube";
export type PlatformConnectionStatus = "disconnected" | "connected" | "expired" | "error";

export type AgentRole =
  | "researcher"
  | "strategist"
  | "scriptwriter"
  | "creative_director"
  | "producer"
  | "narrator"
  | "editor"
  | "reviewer"
  | "publisher"
  | "analyst";

export type AgentStatus = "idle" | "running" | "error" | "disabled" | "integration_pending";

export type VideoStatus =
  | "draft"
  | "in_production"
  | "pending_approval"
  | "approved"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "rejected"
  | "cancelled";

export type ApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "changes_requested"
  | "expired";

export interface ColorPalette {
  primary: string;
  secondary: string;
  accent: string;
}

export interface Channel {
  id: string;
  owner_id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  description: string | null;
  bio: string | null;
  niche: string;
  subniche: string;
  target_audience: string;
  tone_of_voice: string;
  language: string;
  visual_identity: Record<string, unknown>;
  color_palette: ColorPalette;
  video_style: string;
  posting_frequency: string;
  main_objective: string;
  status: ChannelStatus;
  is_affiliate_enabled: boolean;
  slot_number: number | null;
  created_at: string;
  updated_at: string;
}

export interface ChannelSettings {
  channel_id: string;
  daily_production_limit: number;
  weekly_production_limit: number;
  auto_schedule: boolean;
  require_telegram_approval: boolean;
  default_platforms: PlatformType[];
  ai_budget_monthly_usd: number;
  ai_spend_current_usd: number;
  custom_config: Record<string, unknown>;
  updated_at: string;
}

export interface ChannelPlatformAccount {
  id: string;
  channel_id: string;
  platform: PlatformType;
  profile_name: string;
  account_handle: string | null;
  external_account_id: string | null;
  status: PlatformConnectionStatus;
  is_active: boolean;
  scopes: string[];
  permissions: Record<string, unknown>;
  publishing_settings: Record<string, unknown>;
  last_verified_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface VideoPlatformVariant {
  id: string;
  channel_id: string;
  video_id: string;
  video_version_id: string;
  platform_account_id: string;
  platform: PlatformType;
  caption: string;
  description: string;
  hashtags: string[];
  cta: string;
  cover_bucket: string;
  cover_path: string | null;
  format: string;
  duration_seconds: number;
  publish_config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AIAgent {
  id: string;
  channel_id: string;
  name: string;
  role: AgentRole;
  system_prompt: string;
  model: string;
  temperature: number;
  max_tokens: number;
  parameters: Record<string, unknown>;
  is_active: boolean;
  status: AgentStatus;
  last_run_at: string | null;
  success_count: number;
  failure_count: number;
  created_at: string;
  updated_at: string;
}

export interface AgentExecution {
  id: string;
  agent_id: string;
  channel_id: string;
  task_id: string | null;
  status: "queued" | "running" | "completed" | "failed" | "retrying" | "integration_pending";
  input_payload: Record<string, unknown>;
  output_payload: Record<string, unknown> | null;
  error_message: string | null;
  tokens_used: number;
  cost_usd: number;
  duration_ms: number | null;
  attempt_number: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
}

export interface Video {
  id: string;
  channel_id: string;
  script_id: string | null;
  title: string;
  description: string;
  caption: string;
  hashtags: string[];
  duration_seconds: number;
  affiliate_product_id: string | null;
  affiliate_link: string | null;
  target_platforms: PlatformType[];
  current_version: number;
  status: VideoStatus;
  created_at: string;
  updated_at: string;
}

export interface VideoVersion {
  id: string;
  video_id: string;
  channel_id: string;
  version_number: number;
  storage_bucket: string;
  storage_path: string | null;
  thumbnail_path: string | null;
  file_size_bytes: number;
  duration_seconds: number;
  resolution: string;
  status: "rendering" | "ready" | "pending_approval" | "approved" | "rejected" | "superseded";
  render_metadata: Record<string, unknown>;
  created_at: string;
}

export interface VideoApproval {
  id: string;
  channel_id: string;
  video_id: string;
  video_version_id: string;
  version_number: number;
  requested_platforms: PlatformType[];
  approved_platforms: PlatformType[];
  requested_platform_account_ids: string[];
  approved_platform_account_ids: string[];
  rejected_platform_account_ids: string[];
  platform_decisions: Record<string, "approved" | "rejected" | "pending">;
  status: ApprovalStatus;
  decided_by_telegram_user_id: number | null;
  decided_by_profile_id: string | null;
  decision_reason: string | null;
  change_request_notes: string | null;
  decided_at: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface Publication {
  id: string;
  channel_id: string;
  video_id: string;
  video_version_id: string;
  approval_id: string;
  status: "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  scheduled_for: string;
  published_at: string | null;
  idempotency_key: string;
  created_at: string;
  updated_at: string;
}

export interface PublicationPlatform {
  id: string;
  publication_id: string;
  channel_id: string;
  video_id: string;
  platform: PlatformType;
  platform_account_id: string | null;
  variant_id: string | null;
  approval_id: string | null;
  external_post_id: string | null;
  external_post_url: string | null;
  status: "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  scheduled_for: string;
  published_at: string | null;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface AffiliateProduct {
  id: string;
  channel_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  price_cents: number;
  currency: string;
  commission_rate: number;
  commission_type: "percentage" | "fixed";
  affiliate_program: string;
  affiliate_url: string;
  source_platform: string;
  status: "active" | "paused" | "archived";
  created_at: string;
  updated_at: string;
}

export interface TelegramUser {
  id: string;
  owner_user_id: string | null;
  telegram_user_id: number;
  telegram_username: string | null;
  display_name: string;
  is_authorized: boolean;
  allowed_channel_ids: string[];
  role: "approver" | "admin" | "viewer";
  created_at: string;
  updated_at: string;
}
