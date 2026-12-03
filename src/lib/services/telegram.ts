import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChannelPlatformAccount, PlatformType } from "@/lib/types/database";

const TELEGRAM_MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB Telegram Bot API limit

export function isTelegramConfigured(): boolean {
  return Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHAT_ID?.trim()
  );
}

async function callTelegramApi(
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; result?: unknown; description?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN não configurado.");
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return res.json();
}

export async function sendVideoForTelegramApproval(
  supabase: SupabaseClient,
  params: {
    channelId: string;
    videoId: string;
    videoVersionId: string;
    platformAccountIds?: string[];
    signedVideoUrl?: string | null;
  }
) {
  const [{ data: channel }, { data: video }, { data: version }, { data: socialAccounts }, { data: variants }] =
    await Promise.all([
      supabase.from("channels").select("*").eq("id", params.channelId).single(),
      supabase
        .from("videos")
        .select("*")
        .eq("id", params.videoId)
        .eq("channel_id", params.channelId)
        .single(),
      supabase
        .from("video_versions")
        .select("*")
        .eq("id", params.videoVersionId)
        .eq("video_id", params.videoId)
        .single(),
      supabase
        .from("channel_platform_accounts")
        .select("*")
        .eq("channel_id", params.channelId)
        .eq("is_active", true),
      supabase
        .from("video_platform_variants")
        .select("*")
        .eq("video_version_id", params.videoVersionId),
    ]);

  if (!channel || !video || !version) {
    throw new Error("Conta, vídeo ou versão não encontrados.");
  }

  const targetAccounts = ((socialAccounts ?? []) as ChannelPlatformAccount[]).filter(
    (acc) =>
      params.platformAccountIds && params.platformAccountIds.length > 0
        ? params.platformAccountIds.includes(acc.id)
        : (video.target_platforms || []).includes(acc.platform)
  );

  const requestedAccountIds = targetAccounts.map((a) => a.id);
  const requestedPlatforms = Array.from(
    new Set(targetAccounts.map((a) => a.platform))
  ) as PlatformType[];

  const initialDecisions: Record<string, "pending"> = {};
  for (const accId of requestedAccountIds) {
    initialDecisions[accId] = "pending";
  }

  // Create approval record first (pending)
  const { data: approval, error: approvalError } = await supabase
    .from("video_approvals")
    .insert({
      channel_id: channel.id,
      video_id: video.id,
      video_version_id: version.id,
      version_number: version.version_number,
      requested_platforms:
        requestedPlatforms.length > 0 ? requestedPlatforms : video.target_platforms,
      requested_platform_account_ids: requestedAccountIds,
      approved_platform_account_ids: [],
      rejected_platform_account_ids: [],
      platform_decisions: initialDecisions,
      status: "pending",
    })
    .select("*")
    .single();

  if (approvalError || !approval) {
    throw new Error(`Erro ao criar registro de aprovação: ${approvalError?.message}`);
  }

  await Promise.all([
    supabase
      .from("videos")
      .update({ status: "pending_approval" })
      .eq("id", video.id)
      .eq("channel_id", channel.id),
    supabase
      .from("video_versions")
      .update({ status: "pending_approval" })
      .eq("id", version.id),
    supabase.from("approval_events").insert({
      approval_id: approval.id,
      channel_id: channel.id,
      video_id: video.id,
      video_version_id: version.id,
      event_type: "sent_to_telegram",
      payload: {
        version_number: version.version_number,
        requested_platforms: requestedPlatforms,
        requested_platform_account_ids: requestedAccountIds,
      },
    }),
  ]);

  if (!isTelegramConfigured()) {
    return {
      approval,
      telegramSent: false,
      status: "integration_pending" as const,
      message:
        "Aprovação registrada como pendente, mas TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID não estão configurados.",
    };
  }

  const chatId = process.env.TELEGRAM_CHAT_ID!;
  const hashtagsText = (video.hashtags || []).join(" ");
  const affiliateText = video.affiliate_link
    ? `\n🔗 <b>Afiliado:</b> ${video.affiliate_link}`
    : "";

  const destinationLines = targetAccounts.map((acc) => {
    const variant = (variants ?? []).find((v) => v.platform_account_id === acc.id);
    const label = acc.profile_name || `${acc.platform.toUpperCase()}`;
    const handle = acc.account_handle ? ` (${acc.account_handle})` : " (OAuth pendente)";
    const ctaNote = variant?.cta ? ` • CTA: ${variant.cta}` : "";
    return `  • <b>${acc.platform.toUpperCase()}</b>: ${label}${handle}${ctaNote}`;
  });

  const caption = [
    `🎬 <b>APROVAÇÃO DE VÍDEO — ${channel.name}</b>`,
    `📌 <b>Nicho:</b> ${channel.niche || "Não definido"}`,
    `🆔 <b>Vídeo:</b> <code>${video.id}</code> (v${version.version_number})`,
    `📝 <b>Título:</b> ${video.title}`,
    `📄 <b>Descrição:</b> ${video.description || "—"}`,
    `⏱️ <b>Duração:</b> ${version.duration_seconds || video.duration_seconds}s`,
    `🎯 <b>Destinos exatos (${targetAccounts.length}):</b>`,
    ...destinationLines,
    `💬 <b>Legenda base:</b> ${video.caption || "—"}`,
    hashtagsText ? `🏷️ <b>Hashtags:</b> ${hashtagsText}` : "",
    affiliateText,
  ]
    .filter(Boolean)
    .join("\n");

  const perAccountRows = targetAccounts.map((acc) => {
    const shortLabel = acc.platform === "tiktok" ? "TikTok" : acc.platform === "instagram" ? "Instagram" : acc.platform;
    return [
      {
        text: `✅ Aprovar ${shortLabel}`,
        callback_data: `approve_one:${approval.id}:${acc.id}`,
      },
      {
        text: `❌ Rejeitar ${shortLabel}`,
        callback_data: `reject_one:${approval.id}:${acc.id}`,
      },
    ];
  });

  const replyMarkup = {
    inline_keyboard: [
      [
        {
          text: "✅ APROVAR TODOS OS DESTINOS",
          callback_data: `approve:${approval.id}`,
        },
      ],
      ...perAccountRows,
      [
        { text: "❌ REJEITAR TODOS", callback_data: `reject:${approval.id}` },
        {
          text: "✏️ SOLICITAR ALTERAÇÕES",
          callback_data: `changes:${approval.id}`,
        },
      ],
    ],
  };

  const exceedsLimit = (version.file_size_bytes ?? 0) > TELEGRAM_MAX_VIDEO_BYTES;
  let apiResult;

  if (params.signedVideoUrl && !exceedsLimit) {
    apiResult = await callTelegramApi("sendVideo", {
      chat_id: chatId,
      video: params.signedVideoUrl,
      caption,
      parse_mode: "HTML",
      reply_markup: replyMarkup,
    });
  } else {
    const linkNotice =
      exceedsLimit && params.signedVideoUrl
        ? `\n\n⚠️ Arquivo acima de 50MB. <a href="${params.signedVideoUrl}">Abrir vídeo temporário protegido</a>`
        : params.signedVideoUrl
        ? `\n\n🎥 <a href="${params.signedVideoUrl}">Visualizar vídeo</a>`
        : "\n\nℹ️ Vídeo armazenado no Storage (sem URL assinada gerada).";

    apiResult = await callTelegramApi("sendMessage", {
      chat_id: chatId,
      text: `${caption}${linkNotice}`,
      parse_mode: "HTML",
      reply_markup: replyMarkup,
    });
  }

  await supabase.from("telegram_messages").insert({
    channel_id: channel.id,
    video_id: video.id,
    approval_id: approval.id,
    chat_id: Number(chatId),
    direction: "outbound",
    message_type: params.signedVideoUrl && !exceedsLimit ? "video" : "text",
    payload: apiResult as Record<string, unknown>,
  });

  return {
    approval,
    telegramSent: Boolean(apiResult.ok),
    status: apiResult.ok ? ("sent" as const) : ("error" as const),
    telegramResponse: apiResult,
  };
}

/**
 * Processes an approval decision (all destinations or a specific social profile).
 * Enforces:
 * 1. Authorized Telegram user check
 * 2. Exact video + version match
 * 3. Idempotency (never duplicates publications)
 * 4. Explicit approval required per social profile before creating publication_platforms
 */
export async function processApprovalDecision(
  supabase: SupabaseClient,
  params: {
    approvalId: string;
    decision: "approve" | "reject" | "changes" | "approve_one" | "reject_one";
    platformAccountId?: string;
    telegramUserId?: number;
    profileId?: string;
    reason?: string;
  }
) {
  const { data: approval, error: appErr } = await supabase
    .from("video_approvals")
    .select("*")
    .eq("id", params.approvalId)
    .single();

  if (appErr || !approval) {
    throw new Error("Solicitação de aprovação não encontrada.");
  }

  // Validate Telegram authorization when triggered via Telegram
  if (typeof params.telegramUserId === "number") {
    const { data: tgUser } = await supabase
      .from("telegram_users")
      .select("*")
      .eq("telegram_user_id", params.telegramUserId)
      .maybeSingle();

    const hasChannelPermission =
      tgUser &&
      tgUser.is_authorized &&
      (tgUser.allowed_channel_ids.length === 0 ||
        tgUser.allowed_channel_ids.includes(approval.channel_id));

    if (!hasChannelPermission) {
      await supabase.from("approval_events").insert({
        approval_id: approval.id,
        channel_id: approval.channel_id,
        video_id: approval.video_id,
        video_version_id: approval.video_version_id,
        event_type: "unauthorized_attempt",
        actor_telegram_user_id: params.telegramUserId,
        payload: {
          decision: params.decision,
          platformAccountId: params.platformAccountId,
        },
      });

      return {
        ok: false,
        code: "UNAUTHORIZED_TELEGRAM_USER" as const,
        message: "Usuário do Telegram não autorizado para aprovar esta conta.",
      };
    }
  }

  // Validate current video version matches the approval version
  const { data: video } = await supabase
    .from("videos")
    .select("*")
    .eq("id", approval.video_id)
    .eq("channel_id", approval.channel_id)
    .single();

  if (!video || video.current_version !== approval.version_number) {
    throw new Error(
      "Esta aprovação pertence a uma versão desatualizada do vídeo e não pode ser reutilizada."
    );
  }

  const now = new Date().toISOString();
  const requestedAccountIds: string[] = approval.requested_platform_account_ids ?? [];
  const currentApprovedIds: string[] = approval.approved_platform_account_ids ?? [];
  const currentRejectedIds: string[] = approval.rejected_platform_account_ids ?? [];
  const platformDecisions: Record<string, string> = {
    ...(approval.platform_decisions ?? {}),
  };

  // Individual destination approval / rejection
  if (params.decision === "approve_one" || params.decision === "reject_one") {
    if (!params.platformAccountId) {
      throw new Error("platformAccountId é obrigatório para aprovação individual.");
    }
    const targetAccId = params.platformAccountId;

    if (
      params.decision === "approve_one" &&
      currentApprovedIds.includes(targetAccId)
    ) {
      await supabase.from("approval_events").insert({
        approval_id: approval.id,
        channel_id: approval.channel_id,
        video_id: approval.video_id,
        video_version_id: approval.video_version_id,
        event_type: "duplicate_blocked",
        actor_telegram_user_id: params.telegramUserId ?? null,
        actor_profile_id: params.profileId ?? null,
        payload: { platformAccountId: targetAccId },
      });
      return {
        ok: true,
        code: "ALREADY_APPROVED_IDEMPOTENT" as const,
        message: "Este perfil social já foi aprovado (idempotência garantida).",
      };
    }

    const { data: targetAccount } = await supabase
      .from("channel_platform_accounts")
      .select("id, platform, profile_name")
      .eq("id", targetAccId)
      .eq("channel_id", approval.channel_id)
      .single();

    if (!targetAccount) {
      throw new Error("Perfil social não pertence a este nicho/conta.");
    }

    if (params.decision === "approve_one") {
      const nextApprovedIds = Array.from(new Set([...currentApprovedIds, targetAccId]));
      const nextRejectedIds = currentRejectedIds.filter((id) => id !== targetAccId);
      platformDecisions[targetAccId] = "approved";

      await supabase
        .from("video_approvals")
        .update({
          status: "approved",
          approved_platform_account_ids: nextApprovedIds,
          rejected_platform_account_ids: nextRejectedIds,
          platform_decisions: platformDecisions,
          decided_by_telegram_user_id: params.telegramUserId ?? null,
          decided_by_profile_id: params.profileId ?? null,
          decided_at: now,
        })
        .eq("id", approval.id);

      await Promise.all([
        supabase
          .from("videos")
          .update({ status: "scheduled" })
          .eq("id", approval.video_id)
          .eq("channel_id", approval.channel_id),
        supabase
          .from("video_versions")
          .update({ status: "approved" })
          .eq("id", approval.video_version_id),
        supabase.from("approval_events").insert({
          approval_id: approval.id,
          channel_id: approval.channel_id,
          video_id: approval.video_id,
          video_version_id: approval.video_version_id,
          event_type: "approved",
          actor_telegram_user_id: params.telegramUserId ?? null,
          actor_profile_id: params.profileId ?? null,
          payload: {
            scope: "single_profile",
            platform_account_id: targetAccId,
            platform: targetAccount.platform,
          },
        }),
      ]);

      const idempotencyKey = `pub:${approval.channel_id}:${approval.video_id}:v${approval.version_number}`;
      const { data: pub, error: pubErr } = await supabase
        .from("publications")
        .upsert(
          {
            channel_id: approval.channel_id,
            video_id: approval.video_id,
            video_version_id: approval.video_version_id,
            approval_id: approval.id,
            status: "scheduled",
            scheduled_for: now,
            idempotency_key: idempotencyKey,
          },
          { onConflict: "idempotency_key" }
        )
        .select("*")
        .single();

      if (pubErr || !pub) {
        throw new Error(`Erro ao agendar publicação: ${pubErr?.message}`);
      }

      const { data: variant } = await supabase
        .from("video_platform_variants")
        .select("id")
        .eq("video_version_id", approval.video_version_id)
        .eq("platform_account_id", targetAccId)
        .maybeSingle();

      await supabase.from("publication_platforms").upsert(
        {
          publication_id: pub.id,
          channel_id: approval.channel_id,
          video_id: approval.video_id,
          platform: targetAccount.platform,
          platform_account_id: targetAccId,
          variant_id: variant?.id ?? null,
          approval_id: approval.id,
          status: "scheduled",
          scheduled_for: now,
        },
        { onConflict: "platform_account_id,video_id" }
      );

      return {
        ok: true,
        code: "APPROVED_SINGLE_PLATFORM" as const,
        publication: pub,
        message: `Perfil ${targetAccount.profile_name || targetAccount.platform} aprovado e agendado.`,
      };
    }

    // reject_one
    const nextRejectedIds = Array.from(new Set([...currentRejectedIds, targetAccId]));
    const nextApprovedIds = currentApprovedIds.filter((id) => id !== targetAccId);
    platformDecisions[targetAccId] = "rejected";

    const allRejected =
      requestedAccountIds.length > 0 &&
      requestedAccountIds.every((id) => nextRejectedIds.includes(id));

    await supabase
      .from("video_approvals")
      .update({
        status: allRejected ? "rejected" : approval.status,
        approved_platform_account_ids: nextApprovedIds,
        rejected_platform_account_ids: nextRejectedIds,
        platform_decisions: platformDecisions,
        decision_reason: params.reason || "Perfil rejeitado individualmente",
        decided_by_telegram_user_id: params.telegramUserId ?? null,
        decided_by_profile_id: params.profileId ?? null,
        decided_at: now,
      })
      .eq("id", approval.id);

    if (allRejected) {
      await supabase
        .from("videos")
        .update({ status: "rejected" })
        .eq("id", approval.video_id)
        .eq("channel_id", approval.channel_id);
    }

    await supabase.from("approval_events").insert({
      approval_id: approval.id,
      channel_id: approval.channel_id,
      video_id: approval.video_id,
      video_version_id: approval.video_version_id,
      event_type: "rejected",
      actor_telegram_user_id: params.telegramUserId ?? null,
      actor_profile_id: params.profileId ?? null,
      payload: {
        scope: "single_profile",
        platform_account_id: targetAccId,
        platform: targetAccount.platform,
        reason: params.reason || "Rejeitado",
      },
    });

    return {
      ok: true,
      code: "REJECTED_SINGLE_PLATFORM" as const,
      message: `Perfil ${targetAccount.profile_name || targetAccount.platform} rejeitado. Publicação bloqueada para este destino.`,
    };
  }

  // Idempotency guard for full-approval
  if (
    approval.status === "approved" &&
    params.decision === "approve" &&
    requestedAccountIds.every((id) => currentApprovedIds.includes(id))
  ) {
    await supabase.from("approval_events").insert({
      approval_id: approval.id,
      channel_id: approval.channel_id,
      video_id: approval.video_id,
      video_version_id: approval.video_version_id,
      event_type: "duplicate_blocked",
      actor_telegram_user_id: params.telegramUserId ?? null,
      actor_profile_id: params.profileId ?? null,
      payload: { reason: "already_approved" },
    });

    return {
      ok: true,
      code: "ALREADY_APPROVED_IDEMPOTENT" as const,
      message: "Aprovação já processada anteriormente (idempotência garantida).",
    };
  }

  if (params.decision === "approve") {
    const approvedPlatforms = (approval.requested_platforms || []) as PlatformType[];
    const toApproveAccountIds = requestedAccountIds.filter(
      (id) => !currentRejectedIds.includes(id)
    );
    for (const accId of toApproveAccountIds) {
      platformDecisions[accId] = "approved";
    }
    const idempotencyKey = `pub:${approval.channel_id}:${approval.video_id}:v${approval.version_number}`;

    await supabase
      .from("video_approvals")
      .update({
        status: "approved",
        approved_platforms: approvedPlatforms,
        approved_platform_account_ids: toApproveAccountIds,
        platform_decisions: platformDecisions,
        decided_by_telegram_user_id: params.telegramUserId ?? null,
        decided_by_profile_id: params.profileId ?? null,
        decided_at: now,
        idempotency_key: `appr:${approval.id}`,
      })
      .eq("id", approval.id);

    await Promise.all([
      supabase
        .from("videos")
        .update({ status: "scheduled" })
        .eq("id", approval.video_id)
        .eq("channel_id", approval.channel_id),
      supabase
        .from("video_versions")
        .update({ status: "approved" })
        .eq("id", approval.video_version_id),
      supabase.from("approval_events").insert({
        approval_id: approval.id,
        channel_id: approval.channel_id,
        video_id: approval.video_id,
        video_version_id: approval.video_version_id,
        event_type: "approved",
        actor_telegram_user_id: params.telegramUserId ?? null,
        actor_profile_id: params.profileId ?? null,
        payload: {
          approved_platforms: approvedPlatforms,
          approved_platform_account_ids: toApproveAccountIds,
        },
      }),
    ]);

    const { data: pub, error: pubErr } = await supabase
      .from("publications")
      .upsert(
        {
          channel_id: approval.channel_id,
          video_id: approval.video_id,
          video_version_id: approval.video_version_id,
          approval_id: approval.id,
          status: "scheduled",
          scheduled_for: now,
          idempotency_key: idempotencyKey,
        },
        { onConflict: "idempotency_key" }
      )
      .select("*")
      .single();

    if (pubErr || !pub) {
      throw new Error(`Erro ao agendar publicação após aprovação: ${pubErr?.message}`);
    }

    if (toApproveAccountIds.length > 0) {
      const { data: accounts } = await supabase
        .from("channel_platform_accounts")
        .select("id, platform")
        .eq("channel_id", approval.channel_id);

      const { data: variants } = await supabase
        .from("video_platform_variants")
        .select("id, platform_account_id")
        .eq("video_version_id", approval.video_version_id);

      for (const accId of toApproveAccountIds) {
        const acc = (accounts ?? []).find((a) => a.id === accId);
        if (!acc) continue;
        const variant = (variants ?? []).find((v) => v.platform_account_id === accId);
        await supabase.from("publication_platforms").upsert(
          {
            publication_id: pub.id,
            channel_id: approval.channel_id,
            video_id: approval.video_id,
            platform: acc.platform,
            platform_account_id: acc.id,
            variant_id: variant?.id ?? null,
            approval_id: approval.id,
            status: "scheduled",
            scheduled_for: now,
          },
          { onConflict: "platform_account_id,video_id" }
        );
      }
    }

    return {
      ok: true,
      code: "APPROVED" as const,
      publication: pub,
      message: "Vídeo aprovado para todos os destinos selecionados e encaminhado para publicação.",
    };
  }

  if (params.decision === "reject") {
    for (const accId of requestedAccountIds) {
      platformDecisions[accId] = "rejected";
    }
    await Promise.all([
      supabase
        .from("video_approvals")
        .update({
          status: "rejected",
          approved_platform_account_ids: [],
          rejected_platform_account_ids: requestedAccountIds,
          platform_decisions: platformDecisions,
          decision_reason: params.reason || "Rejeitado na revisão",
          decided_by_telegram_user_id: params.telegramUserId ?? null,
          decided_by_profile_id: params.profileId ?? null,
          decided_at: now,
        })
        .eq("id", approval.id),
      supabase
        .from("videos")
        .update({ status: "rejected" })
        .eq("id", approval.video_id)
        .eq("channel_id", approval.channel_id),
      supabase
        .from("video_versions")
        .update({ status: "rejected" })
        .eq("id", approval.video_version_id),
      supabase.from("approval_events").insert({
        approval_id: approval.id,
        channel_id: approval.channel_id,
        video_id: approval.video_id,
        video_version_id: approval.video_version_id,
        event_type: "rejected",
        actor_telegram_user_id: params.telegramUserId ?? null,
        actor_profile_id: params.profileId ?? null,
        payload: { reason: params.reason || "Rejeitado" },
      }),
    ]);

    return {
      ok: true,
      code: "REJECTED" as const,
      message: "Vídeo rejeitado. Publicação bloqueada.",
    };
  }

  // decision === 'changes': preserve previous version, create v+1 and new production task
  const nextVersion = video.current_version + 1;
  await Promise.all([
    supabase
      .from("video_approvals")
      .update({
        status: "changes_requested",
        change_request_notes: params.reason || "Alterações solicitadas",
        decided_by_telegram_user_id: params.telegramUserId ?? null,
        decided_by_profile_id: params.profileId ?? null,
        decided_at: now,
      })
      .eq("id", approval.id),
    supabase
      .from("video_versions")
      .update({ status: "superseded" })
      .eq("id", approval.video_version_id),
    supabase
      .from("videos")
      .update({ current_version: nextVersion, status: "in_production" })
      .eq("id", approval.video_id)
      .eq("channel_id", approval.channel_id),
    supabase.from("video_versions").insert({
      video_id: approval.video_id,
      channel_id: approval.channel_id,
      version_number: nextVersion,
      storage_bucket: "video-rendered",
      storage_path: `${approval.channel_id}/${approval.video_id}/v${nextVersion}/final.mp4`,
      duration_seconds: video.duration_seconds,
      status: "rendering",
    }),
    supabase.from("agent_tasks").insert({
      channel_id: approval.channel_id,
      task_type: "revision_requested",
      status: "queued",
      payload: {
        video_id: approval.video_id,
        previous_version: approval.version_number,
        target_version: nextVersion,
        notes: params.reason || "Alterações solicitadas",
      },
    }),
    supabase.from("approval_events").insert({
      approval_id: approval.id,
      channel_id: approval.channel_id,
      video_id: approval.video_id,
      video_version_id: approval.video_version_id,
      event_type: "changes_requested",
      actor_telegram_user_id: params.telegramUserId ?? null,
      actor_profile_id: params.profileId ?? null,
      payload: { notes: params.reason || "Alterações solicitadas", nextVersion },
    }),
  ]);

  return {
    ok: true,
    code: "CHANGES_REQUESTED" as const,
    nextVersion,
    message: `Alterações solicitadas. Nova versão v${nextVersion} criada em produção.`,
  };
}
