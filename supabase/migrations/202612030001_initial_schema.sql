-- AI Content Factory — Multi-Account Initial Schema Migration
-- Strictly enforces channel_id isolation, approval-before-publish invariants,
-- and non-destructive history preservation on approvals, financials, and logs.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- HELPER TRIGGER FOR updated_at
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. CORE STRUCTURE: profiles, channels, members, settings, platforms
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  avatar_url text,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name text NOT NULL,
  username text,
  avatar_url text,
  description text,
  bio text,
  niche text NOT NULL DEFAULT '',
  subniche text NOT NULL DEFAULT '',
  target_audience text NOT NULL DEFAULT '',
  tone_of_voice text NOT NULL DEFAULT '',
  language text NOT NULL DEFAULT 'pt-BR',
  visual_identity jsonb NOT NULL DEFAULT '{}'::jsonb,
  color_palette jsonb NOT NULL DEFAULT '{"primary":"#6366f1","secondary":"#1e293b","accent":"#22d3ee"}'::jsonb,
  video_style text NOT NULL DEFAULT '',
  posting_frequency text NOT NULL DEFAULT '1x/dia',
  main_objective text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('active', 'paused', 'archived', 'available')),
  is_affiliate_enabled boolean NOT NULL DEFAULT false,
  slot_number integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_channels_owner_id ON public.channels(owner_id);
CREATE INDEX IF NOT EXISTS idx_channels_status ON public.channels(status);

CREATE TABLE IF NOT EXISTS public.channel_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_channel_members_user_id ON public.channel_members(user_id);

CREATE TABLE IF NOT EXISTS public.channel_settings (
  channel_id uuid PRIMARY KEY REFERENCES public.channels(id) ON DELETE CASCADE,
  daily_production_limit integer NOT NULL DEFAULT 3 CHECK (daily_production_limit >= 0),
  weekly_production_limit integer NOT NULL DEFAULT 15 CHECK (weekly_production_limit >= 0),
  auto_schedule boolean NOT NULL DEFAULT false,
  require_telegram_approval boolean NOT NULL DEFAULT true,
  default_platforms text[] NOT NULL DEFAULT ARRAY['instagram', 'tiktok', 'youtube'],
  ai_budget_monthly_usd numeric(10,2) NOT NULL DEFAULT 50.00,
  ai_spend_current_usd numeric(10,4) NOT NULL DEFAULT 0.0000,
  custom_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.channel_platform_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  account_handle text,
  external_account_id text,
  status text NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected', 'connected', 'expired', 'error')),
  scopes text[] NOT NULL DEFAULT ARRAY[]::text[],
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_verified_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_channel_platform_accounts_channel ON public.channel_platform_accounts(channel_id);

-- Credentials are strictly isolated from client access via RLS (service_role only)
CREATE TABLE IF NOT EXISTS public.platform_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_account_id uuid NOT NULL UNIQUE REFERENCES public.channel_platform_accounts(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  encrypted_access_token text NOT NULL,
  encrypted_refresh_token text,
  token_iv text NOT NULL,
  token_tag text NOT NULL,
  expires_at timestamptz,
  key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. AI AGENTS (Strictly scoped per channel_id; zero cross-channel sharing)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN (
    'researcher', 'strategist', 'scriptwriter', 'creative_director',
    'producer', 'narrator', 'editor', 'reviewer', 'publisher', 'analyst'
  )),
  system_prompt text NOT NULL,
  model text NOT NULL DEFAULT 'gpt-4o-mini',
  temperature numeric(3,2) NOT NULL DEFAULT 0.70 CHECK (temperature >= 0 AND temperature <= 2),
  max_tokens integer NOT NULL DEFAULT 2048,
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'error', 'disabled', 'integration_pending')),
  last_run_at timestamptz,
  success_count integer NOT NULL DEFAULT 0,
  failure_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, role)
);

CREATE INDEX IF NOT EXISTS idx_ai_agents_channel_id ON public.ai_agents(channel_id);

CREATE TABLE IF NOT EXISTS public.agent_prompts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.ai_agents(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  system_prompt text NOT NULL,
  user_prompt_template text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, version)
);

CREATE TABLE IF NOT EXISTS public.agent_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.ai_agents(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  memory_key text NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  importance integer NOT NULL DEFAULT 5 CHECK (importance >= 1 AND importance <= 10),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, channel_id, memory_key)
);

CREATE INDEX IF NOT EXISTS idx_agent_memory_channel_agent ON public.agent_memory(channel_id, agent_id);

CREATE TABLE IF NOT EXISTS public.agent_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  agent_id uuid REFERENCES public.ai_agents(id) ON DELETE SET NULL,
  production_run_id uuid,
  task_type text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled', 'integration_pending')),
  priority integer NOT NULL DEFAULT 5,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  next_retry_at timestamptz,
  locked_by text,
  locked_at timestamptz,
  idempotency_key text UNIQUE,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_tasks_channel_status ON public.agent_tasks(channel_id, status);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_queue ON public.agent_tasks(status, next_retry_at, priority);

CREATE TABLE IF NOT EXISTS public.agent_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.ai_agents(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.agent_tasks(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'retrying', 'integration_pending')),
  input_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_payload jsonb,
  error_message text,
  tokens_used integer NOT NULL DEFAULT 0,
  cost_usd numeric(10,6) NOT NULL DEFAULT 0,
  duration_ms integer,
  attempt_number integer NOT NULL DEFAULT 1,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_executions_channel_agent ON public.agent_executions(channel_id, agent_id, created_at DESC);

-- ============================================================================
-- 3. AFFILIATES (Referenced by videos, so defined before videos)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.affiliate_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  image_url text,
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency text NOT NULL DEFAULT 'BRL',
  commission_rate numeric(6,2) NOT NULL DEFAULT 0 CHECK (commission_rate >= 0),
  commission_type text NOT NULL DEFAULT 'percentage' CHECK (commission_type IN ('percentage', 'fixed')),
  affiliate_program text NOT NULL DEFAULT '',
  affiliate_url text NOT NULL,
  source_platform text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_products_channel ON public.affiliate_products(channel_id);

-- ============================================================================
-- 4. CONTENT PRODUCTION: trends, ideas, scripts, videos, versions, assets, scenes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.content_trends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  title text NOT NULL,
  source text NOT NULL DEFAULT 'manual',
  url text,
  relevance_score numeric(5,2) NOT NULL DEFAULT 0,
  raw_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  discovered_by_agent_id uuid REFERENCES public.ai_agents(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_trends_channel ON public.content_trends(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.content_ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  trend_id uuid REFERENCES public.content_trends(id) ON DELETE SET NULL,
  title text NOT NULL,
  angle text,
  format text NOT NULL DEFAULT 'short_video',
  target_platforms text[] NOT NULL DEFAULT ARRAY['instagram', 'tiktok', 'youtube'],
  priority integer NOT NULL DEFAULT 5,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'selected', 'in_production', 'produced', 'discarded')),
  created_by_agent_id uuid REFERENCES public.ai_agents(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_ideas_channel ON public.content_ideas(channel_id, status);

CREATE TABLE IF NOT EXISTS public.scripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  idea_id uuid REFERENCES public.content_ideas(id) ON DELETE SET NULL,
  title text NOT NULL,
  hook text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  cta text NOT NULL DEFAULT '',
  affiliate_disclosure text,
  current_version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scripts_channel ON public.scripts(channel_id);

CREATE TABLE IF NOT EXISTS public.script_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  script_id uuid NOT NULL REFERENCES public.scripts(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  change_notes text,
  created_by_agent_id uuid REFERENCES public.ai_agents(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (script_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  script_id uuid REFERENCES public.scripts(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  caption text NOT NULL DEFAULT '',
  hashtags text[] NOT NULL DEFAULT ARRAY[]::text[],
  duration_seconds integer NOT NULL DEFAULT 0,
  affiliate_product_id uuid REFERENCES public.affiliate_products(id) ON DELETE SET NULL,
  affiliate_link text,
  target_platforms text[] NOT NULL DEFAULT ARRAY['instagram', 'tiktok', 'youtube'],
  current_version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'in_production', 'pending_approval', 'approved',
    'scheduled', 'publishing', 'published', 'failed', 'rejected', 'cancelled'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_videos_channel_status ON public.videos(channel_id, status);

CREATE TABLE IF NOT EXISTS public.video_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE RESTRICT,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  version_number integer NOT NULL,
  storage_bucket text NOT NULL DEFAULT 'video-rendered',
  storage_path text,
  thumbnail_path text,
  file_size_bytes bigint DEFAULT 0,
  duration_seconds integer NOT NULL DEFAULT 0,
  resolution text DEFAULT '1080x1920',
  status text NOT NULL DEFAULT 'rendering' CHECK (status IN (
    'rendering', 'ready', 'pending_approval', 'approved', 'rejected', 'superseded'
  )),
  render_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (video_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_video_versions_video ON public.video_versions(video_id);

CREATE TABLE IF NOT EXISTS public.video_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  video_version_id uuid REFERENCES public.video_versions(id) ON DELETE SET NULL,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  asset_type text NOT NULL CHECK (asset_type IN ('original', 'rendered', 'thumbnail', 'voiceover', 'subtitle', 'brand', 'b_roll')),
  storage_bucket text NOT NULL,
  storage_path text NOT NULL,
  mime_type text,
  size_bytes bigint DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.video_scenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  script_version_id uuid REFERENCES public.script_versions(id) ON DELETE SET NULL,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  scene_order integer NOT NULL,
  visual_prompt text NOT NULL DEFAULT '',
  narration_text text NOT NULL DEFAULT '',
  duration_seconds numeric(6,2) NOT NULL DEFAULT 3.0,
  transition text DEFAULT 'cut',
  asset_id uuid REFERENCES public.video_assets(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (video_id, scene_order)
);

-- ============================================================================
-- 5. TELEGRAM & APPROVALS (Preserves full audit trail; ON DELETE RESTRICT)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.telegram_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  telegram_user_id bigint UNIQUE NOT NULL,
  telegram_username text,
  display_name text NOT NULL DEFAULT '',
  is_authorized boolean NOT NULL DEFAULT false,
  allowed_channel_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  role text NOT NULL DEFAULT 'approver' CHECK (role IN ('approver', 'admin', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.video_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE RESTRICT,
  video_version_id uuid NOT NULL REFERENCES public.video_versions(id) ON DELETE RESTRICT,
  version_number integer NOT NULL,
  requested_platforms text[] NOT NULL DEFAULT ARRAY[]::text[],
  approved_platforms text[] NOT NULL DEFAULT ARRAY[]::text[],
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'changes_requested', 'expired')),
  decided_by_telegram_user_id bigint,
  decided_by_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  decision_reason text,
  change_request_notes text,
  decided_at timestamptz,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_video_approvals_channel_status ON public.video_approvals(channel_id, status);
CREATE INDEX IF NOT EXISTS idx_video_approvals_video_version ON public.video_approvals(video_id, video_version_id);

CREATE TABLE IF NOT EXISTS public.approval_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_id uuid REFERENCES public.video_approvals(id) ON DELETE RESTRICT,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE RESTRICT,
  video_version_id uuid NOT NULL REFERENCES public.video_versions(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'sent_to_telegram', 'approved', 'rejected', 'changes_requested',
    'unauthorized_attempt', 'duplicate_blocked'
  )),
  actor_telegram_user_id bigint,
  actor_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_approval_events_channel ON public.approval_events(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.telegram_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid REFERENCES public.channels(id) ON DELETE SET NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  approval_id uuid REFERENCES public.video_approvals(id) ON DELETE SET NULL,
  chat_id bigint NOT NULL,
  message_id bigint,
  direction text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  message_type text NOT NULL DEFAULT 'text',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 6. PUBLICATIONS & SCHEDULING (Requires explicit approved video_approval)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE RESTRICT,
  video_version_id uuid NOT NULL REFERENCES public.video_versions(id) ON DELETE RESTRICT,
  approval_id uuid NOT NULL REFERENCES public.video_approvals(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'publishing', 'published', 'failed', 'cancelled')),
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  idempotency_key text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_publications_channel_schedule ON public.publications(channel_id, scheduled_for);

-- Database-level guardrail: NEVER allow a publication without an explicit 'approved' video_approval
-- matching the exact channel_id, video_id, and video_version_id.
CREATE OR REPLACE FUNCTION public.enforce_publication_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_approval record;
BEGIN
  SELECT id, status, channel_id, video_id, video_version_id
    INTO v_approval
    FROM public.video_approvals
   WHERE id = NEW.approval_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publication blocked: approval_id % does not exist.', NEW.approval_id;
  END IF;

  IF v_approval.status <> 'approved' THEN
    RAISE EXCEPTION 'Publication blocked: approval % status is %, must be approved.', NEW.approval_id, v_approval.status;
  END IF;

  IF v_approval.channel_id <> NEW.channel_id
     OR v_approval.video_id <> NEW.video_id
     OR v_approval.video_version_id <> NEW.video_version_id THEN
    RAISE EXCEPTION 'Publication blocked: approval % does not match channel/video/version.', NEW.approval_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_publication_approval ON public.publications;
CREATE TRIGGER trg_enforce_publication_approval
  BEFORE INSERT OR UPDATE OF approval_id, channel_id, video_id, video_version_id ON public.publications
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_publication_approval();

CREATE TABLE IF NOT EXISTS public.publication_platforms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id uuid NOT NULL REFERENCES public.publications(id) ON DELETE RESTRICT,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE RESTRICT,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  platform_account_id uuid REFERENCES public.channel_platform_accounts(id) ON DELETE SET NULL,
  external_post_id text,
  external_post_url text,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'publishing', 'published', 'failed', 'cancelled')),
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, video_id, platform)
);

CREATE TABLE IF NOT EXISTS public.publication_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id uuid NOT NULL REFERENCES public.publications(id) ON DELETE RESTRICT,
  publication_platform_id uuid REFERENCES public.publication_platforms(id) ON DELETE SET NULL,
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  level text NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warn', 'error')),
  message text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  job_type text NOT NULL,
  reference_id uuid,
  run_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  backoff_seconds integer NOT NULL DEFAULT 60,
  idempotency_key text UNIQUE,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due ON public.scheduled_jobs(status, run_at);

-- ============================================================================
-- 7. AFFILIATE TRACKING: links, clicks, sales
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.affiliate_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.affiliate_products(id) ON DELETE CASCADE,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  short_code text UNIQUE NOT NULL,
  destination_url text NOT NULL,
  utm_params jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.affiliate_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  link_id uuid NOT NULL REFERENCES public.affiliate_links(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.affiliate_products(id) ON DELETE RESTRICT,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  referrer text,
  user_agent_hash text,
  clicked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_clicks_channel ON public.affiliate_clicks(channel_id, clicked_at DESC);

CREATE TABLE IF NOT EXISTS public.affiliate_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.affiliate_products(id) ON DELETE RESTRICT,
  link_id uuid REFERENCES public.affiliate_links(id) ON DELETE SET NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  order_reference text,
  sale_amount_cents integer NOT NULL DEFAULT 0,
  commission_cents integer NOT NULL DEFAULT 0,
  is_confirmed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'estimated' CHECK (status IN ('estimated', 'pending', 'confirmed', 'refunded')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_sales_channel ON public.affiliate_sales(channel_id, occurred_at DESC);

-- ============================================================================
-- 8. METRICS & FINANCIALS (Non-cascading on financial history)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.analytics_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube', 'all')),
  views bigint NOT NULL DEFAULT 0,
  likes bigint NOT NULL DEFAULT 0,
  comments bigint NOT NULL DEFAULT 0,
  shares bigint NOT NULL DEFAULT 0,
  followers_total bigint NOT NULL DEFAULT 0,
  followers_gained integer NOT NULL DEFAULT 0,
  watch_time_seconds bigint NOT NULL DEFAULT 0,
  is_estimated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, metric_date, platform)
);

CREATE TABLE IF NOT EXISTS public.analytics_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  views bigint NOT NULL DEFAULT 0,
  likes bigint NOT NULL DEFAULT 0,
  comments bigint NOT NULL DEFAULT 0,
  shares bigint NOT NULL DEFAULT 0,
  avg_watch_seconds numeric(8,2) NOT NULL DEFAULT 0,
  retention_rate numeric(5,2) NOT NULL DEFAULT 0,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, video_id, platform)
);

CREATE TABLE IF NOT EXISTS public.channel_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL UNIQUE REFERENCES public.channels(id) ON DELETE CASCADE,
  total_videos integer NOT NULL DEFAULT 0,
  published_videos integer NOT NULL DEFAULT 0,
  total_views bigint NOT NULL DEFAULT 0,
  total_followers bigint NOT NULL DEFAULT 0,
  total_affiliate_clicks bigint NOT NULL DEFAULT 0,
  total_confirmed_sales integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.revenue_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  name text NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('affiliate', 'adsense', 'sponsorship', 'other')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  source_id uuid REFERENCES public.revenue_sources(id) ON DELETE SET NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE SET NULL,
  amount_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'BRL',
  is_confirmed boolean NOT NULL DEFAULT false,
  description text,
  earned_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE RESTRICT,
  category text NOT NULL CHECK (category IN ('ai_api', 'rendering', 'storage', 'ads', 'tools', 'other')),
  amount_cents integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'BRL',
  description text,
  incurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 9. SYSTEM: settings, integrations, audit_logs, notifications
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid REFERENCES public.channels(id) ON DELETE CASCADE,
  provider text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('configured', 'pending', 'error')),
  config_public jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid REFERENCES public.channels(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_type text NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user', 'agent', 'telegram', 'system')),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_channel ON public.audit_logs(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES public.channels(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error', 'success')),
  is_read boolean NOT NULL DEFAULT false,
  action_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- UPDATED_AT TRIGGERS
-- ============================================================================
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'channels', 'channel_settings', 'channel_platform_accounts',
    'platform_credentials', 'ai_agents', 'agent_memory', 'agent_tasks',
    'affiliate_products', 'content_ideas', 'scripts', 'videos',
    'telegram_users', 'video_approvals', 'publications', 'publication_platforms',
    'scheduled_jobs', 'channel_metrics', 'system_settings', 'integrations'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
  END LOOP;
END;
$$;
