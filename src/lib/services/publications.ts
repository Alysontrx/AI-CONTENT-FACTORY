import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformType } from "@/lib/types/database";

/**
 * Validates that a video + version + specific social profile (if given)
 * has an explicit 'approved' video_approval before scheduling/publishing.
 */
export async function assertExplicitApproval(
  supabase: SupabaseClient,
  params: {
    channelId: string;
    videoId: string;
    videoVersionId: string;
    platformAccountId?: string;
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

  if (params.platformAccountId) {
    const rejectedIds: string[] = approval.rejected_platform_account_ids ?? [];
    const approvedIds: string[] = approval.approved_platform_account_ids ?? [];
    if (rejectedIds.includes(params.platformAccountId)) {
      throw new Error(
        "Publicação bloqueada: este perfil social foi rejeitado na aprovação."
      );
    }
    if (approvedIds.length > 0 && !approvedIds.includes(params.platformAccountId)) {
      throw new Error(
        "Publicação bloqueada: este perfil social não foi aprovado."
      );
    }
  }

  return approval;
}

export async function scheduleApprovedPublication(
  supabase: SupabaseClient,
  params: {
    channelId: string;
    videoId: string;
    videoVersionId: string;
    platformAccountIds?: string[];
    platforms?: PlatformType[];
    scheduledFor: string;
  }
) {
  const approval = await assertExplicitApproval(supabase, {
    channelId: params.channelId,
    videoId: params.videoId,
    videoVersionId: params.videoVersionId,
  });

  const targetAccountIds =
    params.platformAccountIds && params.platformAccountIds.length > 0
      ? params.platformAccountIds
      : (approval.approved_platform_account_ids as string[]) ?? [];

  for (const accId of targetAccountIds) {
    await assertExplicitApproval(supabase, {
      channelId: params.channelId,
      videoId: params.videoId,
      videoVersionId: params.videoVersionId,
      platformAccountId: accId,
    });
  }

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

  if (targetAccountIds.length > 0) {
    const { data: accounts } = await supabase
      .from("channel_platform_accounts")
      .select("id, platform")
      .eq("channel_id", params.channelId);

    for (const accId of targetAccountIds) {
      const acc = (accounts ?? []).find((a) => a.id === accId);
      if (!acc) continue;
      await supabase.from("publication_platforms").upsert(
        {
          publication_id: publication.id,
          channel_id: params.channelId,
          video_id: params.videoId,
          platform: acc.platform,
          platform_account_id: acc.id,
          approval_id: approval.id,
          status: "scheduled",
          scheduled_for: params.scheduledFor,
        },
        { onConflict: "platform_account_id,video_id" }
      );
    }
  }

  await supabase.from("publication_logs").insert({
    publication_id: publication.id,
    channel_id: params.channelId,
    level: "info",
    message: `Publicação agendada para ${params.scheduledFor}.`,
    details: { approval_id: approval.id, platform_account_ids: targetAccountIds },
  });

  return publication;
}
