-- AI Content Factory — Migration 0005: Editorial Niches vs. Social Profiles (3 Niches -> 6 Profiles: 3 TikTok + 3 Instagram)
-- Separates editorial teams (channels + ai_agents) from individual social platform accounts (channel_platform_accounts).
-- Supports platform-adapted variants and per-destination Telegram approvals.

-- 1. Allow multiple social profiles per platform in a channel in the future (remove rigid UNIQUE(channel_id, platform))
ALTER TABLE public.channel_platform_accounts
  DROP CONSTRAINT IF EXISTS channel_platform_accounts_channel_id_platform_key;

ALTER TABLE public.channel_platform_accounts
  ADD COLUMN IF NOT EXISTS profile_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS publishing_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- 2. Platform-adapted variants for each base video (shares video_version_id, adapts caption/hashtags/CTA/cover/format)
CREATE TABLE IF NOT EXISTS public.video_platform_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  video_version_id uuid NOT NULL REFERENCES public.video_versions(id) ON DELETE CASCADE,
  platform_account_id uuid NOT NULL REFERENCES public.channel_platform_accounts(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'youtube')),
  caption text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  hashtags text[] NOT NULL DEFAULT ARRAY[]::text[],
  cta text NOT NULL DEFAULT '',
  cover_bucket text DEFAULT 'video-thumbnails',
  cover_path text,
  format text NOT NULL DEFAULT '9:16',
  duration_seconds integer NOT NULL DEFAULT 45,
  publish_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (video_version_id, platform_account_id)
);

CREATE INDEX IF NOT EXISTS idx_video_platform_variants_video ON public.video_platform_variants(video_id, video_version_id);
CREATE INDEX IF NOT EXISTS idx_video_platform_variants_account ON public.video_platform_variants(platform_account_id);

DROP TRIGGER IF EXISTS trg_video_platform_variants_updated_at ON public.video_platform_variants;
CREATE TRIGGER trg_video_platform_variants_updated_at
  BEFORE UPDATE ON public.video_platform_variants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS on video_platform_variants
ALTER TABLE public.video_platform_variants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "video_platform_variants_channel_select" ON public.video_platform_variants
  FOR SELECT USING (public.user_has_channel_access(channel_id));
CREATE POLICY "video_platform_variants_channel_insert" ON public.video_platform_variants
  FOR INSERT WITH CHECK (public.user_can_manage_channel(channel_id));
CREATE POLICY "video_platform_variants_channel_update" ON public.video_platform_variants
  FOR UPDATE USING (public.user_can_manage_channel(channel_id))
  WITH CHECK (public.user_can_manage_channel(channel_id));
CREATE POLICY "video_platform_variants_channel_delete" ON public.video_platform_variants
  FOR DELETE USING (public.user_can_manage_channel(channel_id));

-- 3. Per-destination approval tracking (allows approving TikTok & Instagram together OR individually)
ALTER TABLE public.video_approvals
  ADD COLUMN IF NOT EXISTS requested_platform_account_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  ADD COLUMN IF NOT EXISTS approved_platform_account_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  ADD COLUMN IF NOT EXISTS rejected_platform_account_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  ADD COLUMN IF NOT EXISTS platform_decisions jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 4. Scope publication_platforms & analytics_daily by platform_account_id for independent social profile metrics/history
ALTER TABLE public.publication_platforms
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.video_platform_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approval_id uuid REFERENCES public.video_approvals(id) ON DELETE RESTRICT;

ALTER TABLE public.publication_platforms
  DROP CONSTRAINT IF EXISTS publication_platforms_channel_id_video_id_platform_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pub_platforms_unique_account_video
  ON public.publication_platforms(platform_account_id, video_id)
  WHERE platform_account_id IS NOT NULL;

ALTER TABLE public.analytics_daily
  ADD COLUMN IF NOT EXISTS platform_account_id uuid REFERENCES public.channel_platform_accounts(id) ON DELETE CASCADE;

-- Enforce at DB level that publication_platforms cannot be scheduled/published for a rejected/unapproved platform_account_id
CREATE OR REPLACE FUNCTION public.enforce_platform_account_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_approval record;
BEGIN
  IF NEW.approval_id IS NULL THEN
    -- Fallback to parent publication approval_id
    SELECT p.approval_id INTO NEW.approval_id
      FROM public.publications p
     WHERE p.id = NEW.publication_id;
  END IF;

  SELECT id, status, approved_platform_account_ids, rejected_platform_account_ids
    INTO v_approval
    FROM public.video_approvals
   WHERE id = NEW.approval_id;

  IF NOT FOUND OR v_approval.status <> 'approved' THEN
    RAISE EXCEPTION 'Publicação bloqueada para perfil %: aprovação não está aprovada.', NEW.platform_account_id;
  END IF;

  IF NEW.platform_account_id IS NOT NULL THEN
    IF NEW.platform_account_id = ANY(v_approval.rejected_platform_account_ids) THEN
      RAISE EXCEPTION 'Publicação bloqueada: perfil social % foi rejeitado nesta aprovação.', NEW.platform_account_id;
    END IF;
    IF array_length(v_approval.approved_platform_account_ids, 1) > 0
       AND NOT (NEW.platform_account_id = ANY(v_approval.approved_platform_account_ids)) THEN
      RAISE EXCEPTION 'Publicação bloqueada: perfil social % não foi explicitamente aprovado.', NEW.platform_account_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_platform_account_approval ON public.publication_platforms;
CREATE TRIGGER trg_enforce_platform_account_approval
  BEFORE INSERT OR UPDATE OF platform_account_id, approval_id ON public.publication_platforms
  FOR EACH ROW EXECUTE FUNCTION public.enforce_platform_account_approval();

-- Update default model for agents to gemini-4-hydrogen
ALTER TABLE public.ai_agents ALTER COLUMN model SET DEFAULT 'gemini-4-hydrogen';
UPDATE public.ai_agents SET model = 'gemini-4-hydrogen' WHERE model = 'gpt-4o-mini';

-- 5. Update agent provisioning & workspace seeding for EXACTLY 3 Niches + 6 Social Profiles (3 TikTok + 3 Instagram)
CREATE OR REPLACE FUNCTION public.provision_default_agents_for_channel(
  p_channel_id uuid,
  p_channel_name text,
  p_niche text,
  p_objective text,
  p_tone text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_affiliate_rule text := '';
BEGIN
  IF p_niche ILIKE '%tecnologia%' OR p_objective ILIKE '%afiliado%' THEN
    v_affiliate_rule := ' IMPORTANTE: Todo conteúdo comercial deve incluir identificação clara de publicidade/afiliado (#publi / link de afiliado). Priorize intenção de compra, demonstração de benefícios e conversão.';
  END IF;

  INSERT INTO public.ai_agents (channel_id, name, role, system_prompt, model, temperature, is_active, status)
  VALUES
    (p_channel_id, 'Pesquisador — ' || p_channel_name, 'researcher',
     'Você é o Pesquisador editorial exclusivo do nicho "' || p_channel_name || '" (' || COALESCE(NULLIF(p_niche,''), 'A definir') || '). Encontre tendências relevantes e indique adaptações para TikTok e Instagram Reels.',
     'gemini-4-hydrogen', 0.75, true, 'idle'),
    (p_channel_id, 'Estrategista — ' || p_channel_name, 'strategist',
     'Você é o Estrategista editorial do nicho "' || p_channel_name || '". Objetivo: ' || COALESCE(NULLIF(p_objective,''), 'Crescimento') || '. Defina pautas únicas e formatos adaptados para TikTok e Instagram.',
     'gemini-4-hydrogen', 0.65, true, 'idle'),
    (p_channel_id, 'Roteirista — ' || p_channel_name, 'scriptwriter',
     'Você é o Roteirista editorial do nicho "' || p_channel_name || '". Tom: ' || COALESCE(NULLIF(p_tone,''), 'Neutro') || '. Crie roteiro base + variações de legenda, CTA e hashtags para TikTok e Instagram.' || v_affiliate_rule,
     'gemini-4-hydrogen', 0.80, true, 'idle'),
    (p_channel_id, 'Diretor Criativo — ' || p_channel_name, 'creative_director',
     'Você é o Diretor Criativo do nicho "' || p_channel_name || '". Defina cenas, capas e identidade visual compatível com TikTok e Instagram Reels.',
     'gemini-4-hydrogen', 0.70, true, 'idle'),
    (p_channel_id, 'Produtor — ' || p_channel_name, 'producer',
     'Você é o Produtor do nicho "' || p_channel_name || '". Organize a geração do vídeo-base e seus assets.',
     'gemini-4-hydrogen', 0.40, true, 'idle'),
    (p_channel_id, 'Narrador — ' || p_channel_name, 'narrator',
     'Você é o Narrador do nicho "' || p_channel_name || '". Prepare marcações de entonação e narração.',
     'gemini-4-hydrogen', 0.50, true, 'idle'),
    (p_channel_id, 'Editor — ' || p_channel_name, 'editor',
     'Você é o Editor do nicho "' || p_channel_name || '". Monte o vídeo-base e prepare cortes/formatos para TikTok e Instagram.',
     'gemini-4-hydrogen', 0.40, true, 'idle'),
    (p_channel_id, 'Revisor — ' || p_channel_name, 'reviewer',
     'Você é o Revisor do nicho "' || p_channel_name || '". Verifique qualidade, precisão e adequação específica para TikTok e Instagram.' || v_affiliate_rule,
     'gemini-4-hydrogen', 0.20, true, 'idle'),
    (p_channel_id, 'Publicador — ' || p_channel_name, 'publisher',
     'Você é o Publicador do nicho "' || p_channel_name || '". Prepare metadados por perfil social SOMENTE após aprovação explícita no Telegram.',
     'gemini-4-hydrogen', 0.30, true, 'idle'),
    (p_channel_id, 'Analista — ' || p_channel_name, 'analyst',
     'Você é o Analista do nicho "' || p_channel_name || '". Acompanhe métricas individuais dos perfis TikTok e Instagram deste nicho.',
     'gemini-4-hydrogen', 0.30, true, 'idle')
  ON CONFLICT (channel_id, role) DO NOTHING;

  INSERT INTO public.channel_settings (channel_id, default_platforms)
  VALUES (p_channel_id, ARRAY['tiktok', 'instagram'])
  ON CONFLICT (channel_id) DO NOTHING;

  -- Provision 1 TikTok + 1 Instagram profile per editorial niche
  IF NOT EXISTS (
    SELECT 1 FROM public.channel_platform_accounts
     WHERE channel_id = p_channel_id AND platform = 'tiktok'
  ) THEN
    INSERT INTO public.channel_platform_accounts (channel_id, platform, profile_name, status)
    VALUES (p_channel_id, 'tiktok', 'TikTok — ' || p_channel_name, 'disconnected');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.channel_platform_accounts
     WHERE channel_id = p_channel_id AND platform = 'instagram'
  ) THEN
    INSERT INTO public.channel_platform_accounts (channel_id, platform, profile_name, status)
    VALUES (p_channel_id, 'instagram', 'Instagram — ' || p_channel_name, 'disconnected');
  END IF;

  INSERT INTO public.channel_metrics (channel_id)
  VALUES (p_channel_id)
  ON CONFLICT (channel_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.seed_default_workspace_channels(p_owner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_count integer;
  v_c1 uuid;
  v_c2 uuid;
  v_c3 uuid;
BEGIN
  SELECT count(*) INTO v_existing_count FROM public.channels WHERE owner_id = p_owner_id;
  IF v_existing_count > 0 THEN
    RETURN;
  END IF;

  -- Nicho 1 — Mistérios e Curiosidades (TikTok + Instagram)
  INSERT INTO public.channels (
    owner_id, name, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Mistérios e Curiosidades',
    'Mistérios históricos, curiosidades científicas, fatos surpreendentes e histórias intrigantes.',
    'Desvendando os maiores mistérios da história e da ciência em vídeos curtos.',
    'Mistérios e Curiosidades',
    'Mistérios Históricos e Ciência',
    'Público curioso de 16 a 45 anos interessado em história, ciência e fatos desconhecidos',
    'Enigmático, envolvente e narrativo',
    'pt-BR',
    '{"primary":"#8b5cf6","secondary":"#1e1b4b","accent":"#c084fc"}'::jsonb,
    'Narração imersiva com cenas cinematográficas, ritmo acelerado e legendas de alto contraste',
    '2x/dia',
    'Crescimento de audiência, retenção e visualizações',
    'active',
    false,
    1
  ) RETURNING id INTO v_c1;

  -- Nicho 2 — Achadinhos e Tecnologia (TikTok + Instagram)
  INSERT INTO public.channels (
    owner_id, name, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Achadinhos e Tecnologia',
    'Gadgets, produtos úteis, acessórios tecnológicos, comparativos e demonstrações com links de afiliado.',
    'Os melhores gadgets e achadinhos tech testados na prática. #publi',
    'Achadinhos e Tecnologia',
    'Gadgets e Produtos Afiliados',
    'Consumidores digitais de 18 a 40 anos buscando praticidade e custo-benefício',
    'Direto, persuasivo, demonstrativo e confiável',
    'pt-BR',
    '{"primary":"#f59e0b","secondary":"#1c1917","accent":"#fbbf24"}'::jsonb,
    'Demonstração dinâmica de produto, foco em benefícios práticos e CTA de compra transparente',
    '2x/dia',
    'Conversão e vendas por afiliados',
    'active',
    true,
    2
  ) RETURNING id INTO v_c2;

  -- Nicho 3 — Inteligência Artificial (TikTok + Instagram)
  INSERT INTO public.channels (
    owner_id, name, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Inteligência Artificial',
    'Ferramentas de IA, tutoriais, aplicações práticas, automação, sites, apps e novidades do mercado.',
    'Domine ferramentas de IA e automações práticas no seu dia a dia.',
    'Inteligência Artificial',
    'Ferramentas de IA e Automação',
    'Profissionais, criadores e empreendedores interessados em produtividade com IA',
    'Didático, claro, atual e autoritativo',
    'pt-BR',
    '{"primary":"#06b6d4","secondary":"#082f49","accent":"#22d3ee"}'::jsonb,
    'Tutorial prático em tela, passo a passo objetivo e foco em utilidade imediata',
    '1x/dia',
    'Crescimento, autoridade e monetização',
    'active',
    true,
    3
  ) RETURNING id INTO v_c3;

  PERFORM public.provision_default_agents_for_channel(v_c1, 'Mistérios e Curiosidades', 'Mistérios e Curiosidades', 'Crescimento de audiência, retenção e visualizações', 'Enigmático, envolvente e narrativo');
  PERFORM public.provision_default_agents_for_channel(v_c2, 'Achadinhos e Tecnologia', 'Achadinhos e Tecnologia', 'Conversão e vendas por afiliados', 'Direto, persuasivo, demonstrativo e confiável');
  PERFORM public.provision_default_agents_for_channel(v_c3, 'Inteligência Artificial', 'Inteligência Artificial', 'Crescimento, autoridade e monetização', 'Didático, claro, atual e autoritativo');
END;
$$;
