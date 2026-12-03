import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  PlatformType,
  Video,
  VideoPlatformVariant,
  VideoVersion,
} from "@/lib/types/database";

export const platformVariantInputSchema = z.object({
  platform_account_id: z.string().uuid(),
  platform: z.enum(["instagram", "tiktok", "youtube"]),
  caption: z.string().max(2200).default(""),
  description: z.string().max(2000).default(""),
  hashtags: z.array(z.string()).default([]),
  cta: z.string().max(300).default(""),
  cover_path: z.string().nullable().optional(),
  format: z.string().default("9:16"),
  duration_seconds: z.number().int().min(1).max(3600).default(45),
  publish_config: z.record(z.string(), z.unknown()).default({}),
});

export const createVideoSchema = z.object({
  channel_id: z.string().uuid("channel_id inválido"),
  script_id: z.string().uuid().nullable().optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(2000).default(""),
  caption: z.string().max(2200).default(""),
  hashtags: z.array(z.string()).default([]),
  duration_seconds: z.number().int().min(0).max(3600).default(45),
  affiliate_product_id: z.string().uuid().nullable().optional(),
  affiliate_link: z.string().url().nullable().optional(),
  target_platforms: z
    .array(z.enum(["instagram", "tiktok", "youtube"]))
    .min(1)
    .default(["tiktok", "instagram"]),
  variants: z.array(platformVariantInputSchema).optional(),
});

export async function checkChannelProductionLimit(
  supabase: SupabaseClient,
  channelId: string
): Promise<{ allowed: boolean; todayCount: number; dailyLimit: number }> {
  const { data: settings } = await supabase
    .from("channel_settings")
    .select("daily_production_limit")
    .eq("channel_id", channelId)
    .maybeSingle();

  const dailyLimit = settings?.daily_production_limit ?? 3;
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const { count } = await supabase
    .from("videos")
    .select("id", { count: "exact", head: true })
    .eq("channel_id", channelId)
    .gte("created_at", startOfDay.toISOString());

  const todayCount = count ?? 0;
  return {
    allowed: todayCount < dailyLimit,
    todayCount,
    dailyLimit,
  };
}

export async function createVideoWithInitialVersion(
  supabase: SupabaseClient,
  input: z.infer<typeof createVideoSchema>
): Promise<{
  video: Video;
  version: VideoVersion;
  variants: VideoPlatformVariant[];
}> {
  const parsed = createVideoSchema.parse(input);

  const limitCheck = await checkChannelProductionLimit(supabase, parsed.channel_id);
  if (!limitCheck.allowed) {
    throw new Error(
      `Limite diário de produção atingido para esta conta (${limitCheck.todayCount}/${limitCheck.dailyLimit}).`
    );
  }

  const { data: video, error: videoError } = await supabase
    .from("videos")
    .insert({
      channel_id: parsed.channel_id,
      script_id: parsed.script_id ?? null,
      title: parsed.title,
      description: parsed.description,
      caption: parsed.caption,
      hashtags: parsed.hashtags,
      duration_seconds: parsed.duration_seconds,
      affiliate_product_id: parsed.affiliate_product_id ?? null,
      affiliate_link: parsed.affiliate_link ?? null,
      target_platforms: parsed.target_platforms as PlatformType[],
      current_version: 1,
      status: "in_production",
    })
    .select("*")
    .single();

  if (videoError || !video) {
    throw new Error(`Erro ao criar vídeo: ${videoError?.message}`);
  }

  const { data: version, error: versionError } = await supabase
    .from("video_versions")
    .insert({
      video_id: video.id,
      channel_id: parsed.channel_id,
      version_number: 1,
      storage_bucket: "video-rendered",
      storage_path: `${parsed.channel_id}/${video.id}/v1/final.mp4`,
      duration_seconds: parsed.duration_seconds,
      status: "ready",
    })
    .select("*")
    .single();

  if (versionError || !version) {
    throw new Error(`Erro ao criar versão do vídeo: ${versionError?.message}`);
  }

  // Generate platform-adapted variants for each active social profile of this editorial niche
  const createdVariants: VideoPlatformVariant[] = [];
  if (parsed.variants && parsed.variants.length > 0) {
    for (const v of parsed.variants) {
      const { data: variant } = await supabase
        .from("video_platform_variants")
        .upsert(
          {
            channel_id: parsed.channel_id,
            video_id: video.id,
            video_version_id: version.id,
            platform_account_id: v.platform_account_id,
            platform: v.platform,
            caption: v.caption || parsed.caption,
            description: v.description || parsed.description,
            hashtags: v.hashtags.length > 0 ? v.hashtags : parsed.hashtags,
            cta: v.cta,
            cover_path:
              v.cover_path ??
              `${parsed.channel_id}/${video.id}/v1/cover-${v.platform}.jpg`,
            format: v.format,
            duration_seconds: v.duration_seconds || parsed.duration_seconds,
            publish_config: v.publish_config,
          },
          { onConflict: "video_version_id,platform_account_id" }
        )
        .select("*")
        .single();
      if (variant) createdVariants.push(variant as VideoPlatformVariant);
    }
  } else {
    // Auto-create default adapted variants for the channel's active social profiles
    const { data: socialAccounts } = await supabase
      .from("channel_platform_accounts")
      .select("id, platform, publishing_settings")
      .eq("channel_id", parsed.channel_id)
      .eq("is_active", true);

    for (const acc of socialAccounts ?? []) {
      const isTikTok = acc.platform === "tiktok";
      const defaultCta = isTikTok
        ? "Siga para mais e comente o que achou!"
        : "Salve este Reels e compartilhe nos Stories!";
      const { data: variant } = await supabase
        .from("video_platform_variants")
        .upsert(
          {
            channel_id: parsed.channel_id,
            video_id: video.id,
            video_version_id: version.id,
            platform_account_id: acc.id,
            platform: acc.platform,
            caption: parsed.caption,
            description: parsed.description,
            hashtags: parsed.hashtags,
            cta: defaultCta,
            cover_path: `${parsed.channel_id}/${video.id}/v1/cover-${acc.platform}.jpg`,
            format: "9:16",
            duration_seconds: parsed.duration_seconds,
            publish_config: acc.publishing_settings ?? {},
          },
          { onConflict: "video_version_id,platform_account_id" }
        )
        .select("*")
        .single();
      if (variant) createdVariants.push(variant as VideoPlatformVariant);
    }
  }

  return {
    video: video as Video,
    version: version as VideoVersion,
    variants: createdVariants,
  };
}

export async function getSignedAssetUrl(
  supabase: SupabaseClient,
  bucket: string,
  path: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return null;
  }
  return data.signedUrl;
}
