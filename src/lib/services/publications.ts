import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformType } from "@/lib/types/database";

/**
 * Validates that a video has an explicit 'approved' video_approval matching
 * the exact channel_id, video_id, and video_version_id before scheduling/publishing.
 */
export async function assertExplicitApproval(
  supabase: SupabaseClient,
  params: {
    channelId: string;
    videoId: string;
    videoVersionId: string;
  }
) {
  const { data: approval, error } = await supabase
    .from("video_approvals")
    .select("*")
    .eq("channel_id", params.channelId)
    .eq("video_id", params.videoId)
    .eq("video_version_id", params.videoVersionId)
    .eq("status", "approved")
    .order("decided_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !approval) {
    throw new Error(
      "Publicação bloqueada: este vídeo/versão não possui aprovação explícita registrada."
    );
  }

  return approval;
}

export async function scheduleApprovedPublication(
  supabase: SupabaseClient,
  params: {
    channelId: string;
    videoId: string;
    videoVersionId: string;
    platforms: PlatformType[];
    scheduledFor: string;
  }
) {
  // Rule 1: Never publish or schedule without explicit approval
  const approval = await assertExplicitApproval(supabase, {
    channelId: params.channelId,
    videoId: params.videoId,
    videoVersionId: params.videoVersionId,
  });

  const idempotencyKey = `pub:${params.channelId}:${params.videoId}:v${approval.version_number}`;

  const { data: publication, error: pubError } = await supabase
    .from("publications")
    .upsert(
      {
        channel_id: params.channelId,
        video_id: params.videoId,
        video_version_id: params.videoVersionId,
        approval_id: approval.id,
        status: "scheduled",
        scheduled_for: params.scheduledFor,
        idempotency_key: idempotencyKey,
      },
      { onConflict: "idempotency_key" }
    )
    .select("*")
    .single();

  if (pubError || !publication) {
    throw new Error(`Erro ao agendar publicação: ${pubError?.message}`);
  }

  for (const platform of params.platforms) {
    await supabase.from("publication_platforms").upsert(
      {
        publication_id: publication.id,
        channel_id: params.channelId,
        video_id: params.videoId,
        platform,
        status: "scheduled",
        scheduled_for: params.scheduledFor,
      },
      { onConflict: "channel_id,video_id,platform" }
    );
  }

  await supabase.from("publication_logs").insert({
    publication_id: publication.id,
    channel_id: params.channelId,
    level: "info",
    message: `Publicação agendada para ${params.scheduledFor} nas plataformas: ${params.platforms.join(", ")}.`,
    details: { approval_id: approval.id, platforms: params.platforms },
  });

  return publication;
}
