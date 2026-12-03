import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Channel, ChannelStatus } from "@/lib/types/database";

export const createChannelSchema = z.object({
  name: z.string().min(2, "Nome deve ter pelo menos 2 caracteres").max(100),
  username: z.string().max(80).nullable().optional(),
  avatar_url: z.string().url().nullable().optional(),
  description: z.string().max(500).nullable().optional(),
  bio: z.string().max(300).nullable().optional(),
  niche: z.string().max(120).default(""),
  subniche: z.string().max(120).default(""),
  target_audience: z.string().max(300).default(""),
  tone_of_voice: z.string().max(200).default(""),
  language: z.string().max(20).default("pt-BR"),
  color_palette: z
    .object({
      primary: z.string().default("#6366f1"),
      secondary: z.string().default("#1e293b"),
      accent: z.string().default("#22d3ee"),
    })
    .optional(),
  video_style: z.string().max(300).default(""),
  posting_frequency: z.string().max(50).default("1x/dia"),
  main_objective: z.string().max(200).default(""),
  status: z.enum(["active", "paused", "archived", "available"]).default("active"),
  is_affiliate_enabled: z.boolean().default(false),
});

export const updateChannelSchema = createChannelSchema.partial();

export async function listChannels(
  supabase: SupabaseClient,
  statusFilter?: ChannelStatus
): Promise<Channel[]> {
  let query = supabase
    .from("channels")
    .select("*")
    .order("slot_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });

  if (statusFilter) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Erro ao listar contas: ${error.message}`);
  return (data ?? []) as Channel[];
}

export async function getChannelById(
  supabase: SupabaseClient,
  channelId: string
): Promise<Channel | null> {
  const { data, error } = await supabase
    .from("channels")
    .select("*")
    .eq("id", channelId)
    .maybeSingle();

  if (error) throw new Error(`Erro ao buscar conta: ${error.message}`);
  return data as Channel | null;
}

export async function createChannel(
  supabase: SupabaseClient,
  ownerId: string,
  input: z.infer<typeof createChannelSchema>
): Promise<Channel> {
  const parsed = createChannelSchema.parse(input);

  const { data: channel, error } = await supabase
    .from("channels")
    .insert({
      owner_id: ownerId,
      name: parsed.name,
      username: parsed.username ?? null,
      avatar_url: parsed.avatar_url ?? null,
      description: parsed.description ?? null,
      bio: parsed.bio ?? null,
      niche: parsed.niche,
      subniche: parsed.subniche,
      target_audience: parsed.target_audience,
      tone_of_voice: parsed.tone_of_voice,
      language: parsed.language,
      color_palette: parsed.color_palette ?? {
        primary: "#6366f1",
        secondary: "#1e293b",
        accent: "#22d3ee",
      },
      video_style: parsed.video_style,
      posting_frequency: parsed.posting_frequency,
      main_objective: parsed.main_objective,
      status: parsed.status,
      is_affiliate_enabled: parsed.is_affiliate_enabled,
    })
    .select("*")
    .single();

  if (error || !channel) {
    throw new Error(`Erro ao criar conta: ${error?.message ?? "desconhecido"}`);
  }

  // Provision 10 independent agents, settings, platform slots & metrics
  const { error: rpcError } = await supabase.rpc(
    "provision_default_agents_for_channel",
    {
      p_channel_id: channel.id,
      p_channel_name: channel.name,
      p_niche: channel.niche,
      p_objective: channel.main_objective,
      p_tone: channel.tone_of_voice,
    }
  );

  if (rpcError) {
    throw new Error(
      `Conta criada, mas falhou ao provisionar agentes: ${rpcError.message}`
    );
  }

  return channel as Channel;
}

export async function updateChannel(
  supabase: SupabaseClient,
  channelId: string,
  input: z.infer<typeof updateChannelSchema>
): Promise<Channel> {
  const parsed = updateChannelSchema.parse(input);

  const { data, error } = await supabase
    .from("channels")
    .update(parsed)
    .eq("id", channelId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Erro ao atualizar conta: ${error?.message ?? "não encontrada"}`);
  }

  return data as Channel;
}

export async function duplicateChannelConfig(
  supabase: SupabaseClient,
  sourceChannelId: string,
  ownerId: string,
  newName?: string
): Promise<Channel> {
  const source = await getChannelById(supabase, sourceChannelId);
  if (!source) {
    throw new Error("Conta de origem não encontrada.");
  }

  const duplicated = await createChannel(supabase, ownerId, {
    name: newName?.trim() || `${source.name} (Cópia)`,
    username: null, // Never copy external username
    avatar_url: source.avatar_url,
    description: source.description,
    bio: source.bio,
    niche: source.niche,
    subniche: source.subniche,
    target_audience: source.target_audience,
    tone_of_voice: source.tone_of_voice,
    language: source.language,
    color_palette: source.color_palette,
    video_style: source.video_style,
    posting_frequency: source.posting_frequency,
    main_objective: source.main_objective,
    status: "paused",
    is_affiliate_enabled: source.is_affiliate_enabled,
  });

  // Copy channel_settings (without spend)
  const { data: sourceSettings } = await supabase
    .from("channel_settings")
    .select("*")
    .eq("channel_id", sourceChannelId)
    .maybeSingle();

  if (sourceSettings) {
    await supabase
      .from("channel_settings")
      .update({
        daily_production_limit: sourceSettings.daily_production_limit,
        weekly_production_limit: sourceSettings.weekly_production_limit,
        auto_schedule: sourceSettings.auto_schedule,
        require_telegram_approval: sourceSettings.require_telegram_approval,
        default_platforms: sourceSettings.default_platforms,
        ai_budget_monthly_usd: sourceSettings.ai_budget_monthly_usd,
      })
      .eq("channel_id", duplicated.id);
  }

  // Copy agent prompt configurations (never agent memory or execution logs!)
  const { data: sourceAgents } = await supabase
    .from("ai_agents")
    .select("role, system_prompt, model, temperature, max_tokens, parameters, is_active")
    .eq("channel_id", sourceChannelId);

  if (sourceAgents && sourceAgents.length > 0) {
    for (const agent of sourceAgents) {
      await supabase
        .from("ai_agents")
        .update({
          system_prompt: agent.system_prompt,
          model: agent.model,
          temperature: agent.temperature,
          max_tokens: agent.max_tokens,
          parameters: agent.parameters,
          is_active: agent.is_active,
        })
        .eq("channel_id", duplicated.id)
        .eq("role", agent.role);
    }
  }

  return duplicated;
}

/**
 * Safely deletes a channel only if it has no protected financial, approval, or publication history.
 * Otherwise, requires archiving instead of destructive deletion to preserve audit integrity.
 */
export async function deleteChannelSafely(
  supabase: SupabaseClient,
  channelId: string
): Promise<{ deleted: boolean; archivedInstead: boolean; reason?: string }> {
  const [approvalsRes, publicationsRes, salesRes] = await Promise.all([
    supabase
      .from("video_approvals")
      .select("id", { count: "exact", head: true })
      .eq("channel_id", channelId),
    supabase
      .from("publications")
      .select("id", { count: "exact", head: true })
      .eq("channel_id", channelId),
    supabase
      .from("affiliate_sales")
      .select("id", { count: "exact", head: true })
      .eq("channel_id", channelId),
  ]);

  const hasProtectedHistory =
    (approvalsRes.count ?? 0) > 0 ||
    (publicationsRes.count ?? 0) > 0 ||
    (salesRes.count ?? 0) > 0;

  if (hasProtectedHistory) {
    await supabase
      .from("channels")
      .update({ status: "archived" })
      .eq("id", channelId);

    return {
      deleted: false,
      archivedInstead: true,
      reason:
        "Conta possui histórico protegido de aprovações, publicações ou vendas. Ela foi arquivada para preservar a auditoria.",
    };
  }

  const { error } = await supabase.from("channels").delete().eq("id", channelId);
  if (error) {
    throw new Error(`Erro ao excluir conta: ${error.message}`);
  }

  return { deleted: true, archivedInstead: false };
}
