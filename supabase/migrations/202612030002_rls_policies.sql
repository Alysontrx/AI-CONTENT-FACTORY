-- AI Content Factory — Row Level Security (RLS) Policies
-- Guarantees strict multi-account isolation:
-- 1. Users only access channels they own or are explicit members of.
-- 2. platform_credentials is NEVER accessible from client JWTs (service_role only).
-- 3. Profiles are automatically created on auth.users signup.

-- ============================================================================
-- AUTO-CREATE PROFILE ON SIGNUP
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- CHANNEL ACCESS HELPER FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.user_has_channel_access(p_channel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.channels c
     WHERE c.id = p_channel_id
       AND c.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.channel_members cm
     WHERE cm.channel_id = p_channel_id
       AND cm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_manage_channel(p_channel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.channels c
     WHERE c.id = p_channel_id
       AND c.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.channel_members cm
     WHERE cm.channel_id = p_channel_id
       AND cm.user_id = auth.uid()
       AND cm.role IN ('owner', 'admin', 'editor')
  );
$$;

-- ============================================================================
-- ENABLE RLS ON ALL USER TABLES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_platform_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_credentials ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_prompts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_executions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.content_trends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.script_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_scenes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.telegram_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publication_platforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publication_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.affiliate_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_clicks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_sales ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.analytics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.earnings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- PROFILES & CHANNELS POLICIES
-- ============================================================================
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (id = auth.uid());

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "channels_select_authorized" ON public.channels
  FOR SELECT USING (public.user_has_channel_access(id));

CREATE POLICY "channels_insert_own" ON public.channels
  FOR INSERT WITH CHECK (owner_id = auth.uid());

CREATE POLICY "channels_update_authorized" ON public.channels
  FOR UPDATE USING (public.user_can_manage_channel(id))
  WITH CHECK (public.user_can_manage_channel(id));

CREATE POLICY "channels_delete_owner_only" ON public.channels
  FOR DELETE USING (owner_id = auth.uid());

CREATE POLICY "channel_members_select" ON public.channel_members
  FOR SELECT USING (public.user_has_channel_access(channel_id));

CREATE POLICY "channel_members_manage_owner" ON public.channel_members
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.channels c WHERE c.id = channel_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.channels c WHERE c.id = channel_id AND c.owner_id = auth.uid())
  );

-- ============================================================================
-- STRICTLY BLOCK CLIENT ACCESS TO CREDENTIALS
-- ============================================================================
-- No SELECT/INSERT/UPDATE/DELETE policies on platform_credentials for authenticated/anon.
-- Only service_role (which bypasses RLS) can read or write encrypted OAuth tokens.

-- ============================================================================
-- CHANNEL-SCOPED POLICIES FOR ALL REMAINING TABLES
-- ============================================================================
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'channel_settings', 'channel_platform_accounts',
    'ai_agents', 'agent_prompts', 'agent_memory', 'agent_tasks', 'agent_executions',
    'content_trends', 'content_ideas', 'scripts', 'script_versions',
    'videos', 'video_versions', 'video_assets', 'video_scenes',
    'video_approvals', 'approval_events', 'telegram_messages',
    'publications', 'publication_platforms', 'publication_logs', 'scheduled_jobs',
    'affiliate_products', 'affiliate_links', 'affiliate_clicks', 'affiliate_sales',
    'analytics_daily', 'analytics_videos', 'channel_metrics',
    'revenue_sources', 'earnings', 'expenses', 'integrations', 'audit_logs'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY "%I_channel_select" ON public.%I FOR SELECT USING (public.user_has_channel_access(channel_id));',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%I_channel_insert" ON public.%I FOR INSERT WITH CHECK (public.user_can_manage_channel(channel_id));',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%I_channel_update" ON public.%I FOR UPDATE USING (public.user_can_manage_channel(channel_id)) WITH CHECK (public.user_can_manage_channel(channel_id));',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%I_channel_delete" ON public.%I FOR DELETE USING (public.user_can_manage_channel(channel_id));',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- Telegram users: scoped to owner_user_id
CREATE POLICY "telegram_users_select_own" ON public.telegram_users
  FOR SELECT USING (owner_user_id = auth.uid());

CREATE POLICY "telegram_users_manage_own" ON public.telegram_users
  FOR ALL USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- Notifications: scoped to user_id or accessible channel
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT USING (
    user_id = auth.uid()
    OR (channel_id IS NOT NULL AND public.user_has_channel_access(channel_id))
  );

CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (
    user_id = auth.uid()
    OR (channel_id IS NOT NULL AND public.user_can_manage_channel(channel_id))
  );

-- System settings: read-only for authenticated users, write via service_role
CREATE POLICY "system_settings_read_auth" ON public.system_settings
  FOR SELECT USING (auth.role() = 'authenticated');
