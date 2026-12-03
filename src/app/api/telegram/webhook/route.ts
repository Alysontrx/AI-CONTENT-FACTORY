import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processApprovalDecision } from "@/lib/services/telegram";

async function replyTelegram(chatId: number, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
    }),
  });
}

async function answerCallback(callbackQueryId: string, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text,
      show_alert: true,
    }),
  });
}

export async function POST(request: Request) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const incomingSecret = request.headers.get("x-telegram-bot-api-secret-token");

  if (!expectedSecret || incomingSecret !== expectedSecret) {
    return NextResponse.json({ error: "Webhook secret inválido." }, { status: 401 });
  }

  let update: Record<string, unknown>;
  try {
    update = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();

  // 1. Handle Inline Button Callbacks (approve / reject / changes)
  if (update.callback_query && typeof update.callback_query === "object") {
    const cq = update.callback_query as {
      id: string;
      from: { id: number; username?: string };
      message?: { chat?: { id: number } };
      data?: string;
    };

    const chatId = cq.message?.chat?.id;
    const expectedChatId = process.env.TELEGRAM_CHAT_ID
      ? Number(process.env.TELEGRAM_CHAT_ID)
      : null;

    if (expectedChatId && chatId !== expectedChatId) {
      await answerCallback(cq.id, "Chat não autorizado para aprovação.");
      return NextResponse.json({ ok: false, error: "unauthorized_chat" }, { status: 403 });
    }

    const dataStr = cq.data ?? "";
    const [action, approvalId, platformAccountId] = dataStr.split(":");

    if (
      !approvalId ||
      !["approve", "reject", "changes", "approve_one", "reject_one"].includes(
        action
      )
    ) {
      await answerCallback(cq.id, "Ação inválida.");
      return NextResponse.json({ ok: true });
    }

    try {
      const result = await processApprovalDecision(supabase, {
        approvalId,
        decision: action as
          | "approve"
          | "reject"
          | "changes"
          | "approve_one"
          | "reject_one",
        platformAccountId,
        telegramUserId: cq.from.id,
      });

      await answerCallback(cq.id, result.message);
      if (chatId) {
        await replyTelegram(
          chatId,
          result.ok
            ? `✅ ${result.message}`
            : `⛔ ${result.message}`
        );
      }

      return NextResponse.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao processar decisão";
      await answerCallback(cq.id, msg);
      return NextResponse.json({ ok: false, error: msg }, { status: 400 });
    }
  }

  // 2. Handle Bot Commands (/start, /status, /contas, /pendentes, /producao, /ajuda)
  if (update.message && typeof update.message === "object") {
    const msg = update.message as {
      chat: { id: number };
      from?: { id: number };
      text?: string;
    };

    const chatId = msg.chat.id;
    const text = (msg.text ?? "").trim();
    const command = text.split(" ")[0].toLowerCase();

    if (command === "/start" || command === "/ajuda") {
      await replyTelegram(
        chatId,
        [
          "🤖 <b>AI Content Factory — Central de Aprovação</b>",
          "",
          "Comandos disponíveis:",
          "/status — Resumo geral da operação",
          "/contas — Listar contas e status",
          "/pendentes — Vídeos aguardando aprovação",
          "/producao — Tarefas em produção agora",
          "/ajuda — Exibir esta ajuda",
        ].join("\n")
      );
    } else if (command === "/contas") {
      const { data: channels } = await supabase
        .from("channels")
        .select("name, niche, status")
        .order("slot_number", { ascending: true });

      const lines = (channels ?? []).map(
        (c) => `• <b>${c.name}</b> — ${c.niche || "Sem nicho"} [<code>${c.status}</code>]`
      );
      await replyTelegram(
        chatId,
        `📂 <b>Contas Cadastradas (${lines.length})</b>\n\n${lines.join("\n") || "Nenhuma conta."}`
      );
    } else if (command === "/pendentes") {
      const { data: pending } = await supabase
        .from("video_approvals")
        .select("id, version_number, channels(name), videos(title)")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(15);

      const lines = (pending ?? []).map((p) => {
        const ch = (p.channels as unknown as { name: string } | null)?.name ?? "Conta";
        const vid = (p.videos as unknown as { title: string } | null)?.title ?? "Vídeo";
        return `• <b>[${ch}]</b> ${vid} (v${p.version_number})`;
      });
      await replyTelegram(
        chatId,
        `⏳ <b>Pendentes de Aprovação (${lines.length})</b>\n\n${lines.join("\n") || "Nenhum vídeo pendente."}`
      );
    } else if (command === "/producao") {
      const { data: tasks } = await supabase
        .from("agent_tasks")
        .select("task_type, status, channels(name)")
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: false })
        .limit(15);

      const lines = (tasks ?? []).map((t) => {
        const ch = (t.channels as unknown as { name: string } | null)?.name ?? "Conta";
        return `• <b>[${ch}]</b> ${t.task_type} — <code>${t.status}</code>`;
      });
      await replyTelegram(
        chatId,
        `⚙️ <b>Em Produção (${lines.length})</b>\n\n${lines.join("\n") || "Nenhuma tarefa em execução."}`
      );
    } else if (command === "/status") {
      const [{ count: activeChannels }, { count: pendingApprovals }, { count: scheduledPubs }] =
        await Promise.all([
          supabase.from("channels").select("id", { count: "exact", head: true }).eq("status", "active"),
          supabase.from("video_approvals").select("id", { count: "exact", head: true }).eq("status", "pending"),
          supabase.from("publications").select("id", { count: "exact", head: true }).eq("status", "scheduled"),
        ]);

      await replyTelegram(
        chatId,
        [
          "📊 <b>Status do AI Content Factory</b>",
          `• Contas ativas: <b>${activeChannels ?? 0}</b>`,
          `• Aguardando aprovação: <b>${pendingApprovals ?? 0}</b>`,
          `• Publicações agendadas: <b>${scheduledPubs ?? 0}</b>`,
        ].join("\n")
      );
    }
  }

  return NextResponse.json({ ok: true });
}
