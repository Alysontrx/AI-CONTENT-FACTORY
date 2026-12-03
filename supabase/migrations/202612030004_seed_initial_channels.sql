-- AI Content Factory — Seed Function for Initial 5 Accounts & 10 Independent Agents per Account
-- Creates 3 active profiles (Mistérios e Curiosidades, Achadinhos e Tecnologia, Inteligência Artificial)
-- and 2 available slots (Perfis 4 e 5) ready for later activation.
-- Does NOT invent real credentials or external usernames.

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
     'Você é o Pesquisador exclusivo da conta "' || p_channel_name || '" (Nicho: ' || COALESCE(NULLIF(p_niche,''), 'A definir') || '). Encontre tendências, assuntos e ideias altamente relevantes apenas para este nicho. Nunca misture contexto de outras contas.' || v_affiliate_rule,
     'gpt-4o-mini', 0.75, true, 'idle'),
    (p_channel_id, 'Estrategista — ' || p_channel_name, 'strategist',
     'Você é o Estrategista exclusivo da conta "' || p_channel_name || '". Objetivo principal: ' || COALESCE(NULLIF(p_objective,''), 'A definir') || '. Defina pautas, ângulos e formatos de alta performance.',
     'gpt-4o-mini', 0.65, true, 'idle'),
    (p_channel_id, 'Roteirista — ' || p_channel_name, 'scriptwriter',
     'Você é o Roteirista exclusivo da conta "' || p_channel_name || '". Tom de comunicação: ' || COALESCE(NULLIF(p_tone,''), 'Neutro') || '. Escreva ganchos fortes nos primeiros 3 segundos, desenvolvimento envolvente e CTA claro.' || v_affiliate_rule,
     'gpt-4o-mini', 0.80, true, 'idle'),
    (p_channel_id, 'Diretor Criativo — ' || p_channel_name, 'creative_director',
     'Você é o Diretor Criativo exclusivo da conta "' || p_channel_name || '". Defina cenas, prompts visuais, ritmo de corte e identidade visual consistente.',
     'gpt-4o-mini', 0.70, true, 'idle'),
    (p_channel_id, 'Produtor — ' || p_channel_name, 'producer',
     'Você é o Produtor exclusivo da conta "' || p_channel_name || '". Organize a geração de materiais, assets visuais e requisitos técnicos de cada cena.',
     'gpt-4o-mini', 0.40, true, 'idle'),
    (p_channel_id, 'Narrador — ' || p_channel_name, 'narrator',
     'Você é o Narrador exclusivo da conta "' || p_channel_name || '". Prepare marcações de entonação, pausas e solicite a geração de narração em áudio.',
     'gpt-4o-mini', 0.50, true, 'idle'),
    (p_channel_id, 'Editor — ' || p_channel_name, 'editor',
     'Você é o Editor exclusivo da conta "' || p_channel_name || '". Organize legendas dinâmicas, cortes, transições e montagem final do vídeo vertical.',
     'gpt-4o-mini', 0.40, true, 'idle'),
    (p_channel_id, 'Revisor — ' || p_channel_name, 'reviewer',
     'Você é o Revisor exclusivo da conta "' || p_channel_name || '". Verifique qualidade, precisão factual, adequação às diretrizes da conta e conformidade comercial.' || v_affiliate_rule,
     'gpt-4o-mini', 0.20, true, 'idle'),
    (p_channel_id, 'Publicador — ' || p_channel_name, 'publisher',
     'Você é o Publicador exclusivo da conta "' || p_channel_name || '". Prepare legendas, hashtags e metadados por plataforma SOMENTE após aprovação explícita no Telegram.',
     'gpt-4o-mini', 0.30, true, 'idle'),
    (p_channel_id, 'Analista — ' || p_channel_name, 'analyst',
     'Você é o Analista exclusivo da conta "' || p_channel_name || '". Acompanhe métricas isoladas desta conta e recomende melhorias baseadas em dados reais.',
     'gpt-4o-mini', 0.30, true, 'idle')
  ON CONFLICT (channel_id, role) DO NOTHING;

  INSERT INTO public.channel_settings (channel_id)
  VALUES (p_channel_id)
  ON CONFLICT (channel_id) DO NOTHING;

  INSERT INTO public.channel_platform_accounts (channel_id, platform, status)
  VALUES
    (p_channel_id, 'instagram', 'disconnected'),
    (p_channel_id, 'tiktok', 'disconnected'),
    (p_channel_id, 'youtube', 'disconnected')
  ON CONFLICT (channel_id, platform) DO NOTHING;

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
  v_c4 uuid;
  v_c5 uuid;
BEGIN
  SELECT count(*) INTO v_existing_count FROM public.channels WHERE owner_id = p_owner_id;
  IF v_existing_count > 0 THEN
    RETURN;
  END IF;

  -- Perfil 1 — Mistérios e Curiosidades (Ativa)
  INSERT INTO public.channels (
    owner_id, name, username, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Mistérios e Curiosidades',
    NULL,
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

  -- Perfil 2 — Achadinhos e Tecnologia (Ativa)
  INSERT INTO public.channels (
    owner_id, name, username, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Achadinhos e Tecnologia',
    NULL,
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

  -- Perfil 3 — Inteligência Artificial (Ativa)
  INSERT INTO public.channels (
    owner_id, name, username, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Inteligência Artificial',
    NULL,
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

  -- Perfil 4 — Conta Disponível 4 (Disponível para ativação posterior)
  INSERT INTO public.channels (
    owner_id, name, username, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Conta Disponível 4',
    NULL,
    'Slot reservado para expansão. Configure nicho, identidade e estratégia quando desejar ativar.',
    '',
    '',
    '',
    '',
    '',
    'pt-BR',
    '{"primary":"#64748b","secondary":"#0f172a","accent":"#94a3b8"}'::jsonb,
    '',
    '1x/dia',
    '',
    'available',
    false,
    4
  ) RETURNING id INTO v_c4;

  -- Perfil 5 — Conta Disponível 5 (Disponível para ativação posterior)
  INSERT INTO public.channels (
    owner_id, name, username, description, bio, niche, subniche, target_audience,
    tone_of_voice, language, color_palette, video_style, posting_frequency,
    main_objective, status, is_affiliate_enabled, slot_number
  ) VALUES (
    p_owner_id,
    'Conta Disponível 5',
    NULL,
    'Slot reservado para expansão. Configure nicho, identidade e estratégia quando desejar ativar.',
    '',
    '',
    '',
    '',
    '',
    'pt-BR',
    '{"primary":"#64748b","secondary":"#0f172a","accent":"#94a3b8"}'::jsonb,
    '',
    '1x/dia',
    '',
    'available',
    false,
    5
  ) RETURNING id INTO v_c5;

  PERFORM public.provision_default_agents_for_channel(v_c1, 'Mistérios e Curiosidades', 'Mistérios e Curiosidades', 'Crescimento de audiência, retenção e visualizações', 'Enigmático, envolvente e narrativo');
  PERFORM public.provision_default_agents_for_channel(v_c2, 'Achadinhos e Tecnologia', 'Achadinhos e Tecnologia', 'Conversão e vendas por afiliados', 'Direto, persuasivo, demonstrativo e confiável');
  PERFORM public.provision_default_agents_for_channel(v_c3, 'Inteligência Artificial', 'Inteligência Artificial', 'Crescimento, autoridade e monetização', 'Didático, claro, atual e autoritativo');
  PERFORM public.provision_default_agents_for_channel(v_c4, 'Conta Disponível 4', '', '', '');
  PERFORM public.provision_default_agents_for_channel(v_c5, 'Conta Disponível 5', '', '', '');
END;
$$;
