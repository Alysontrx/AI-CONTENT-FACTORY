import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runAgentTask } from "@/lib/services/agents";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await request.json();
    const { channelId, agentId, taskType, promptInput, idempotencyKey } = body;

    if (!channelId || !agentId || !promptInput) {
      return NextResponse.json(
        { error: "channelId, agentId e promptInput são obrigatórios." },
        { status: 400 }
      );
    }

    const result = await runAgentTask(supabase, {
      channelId,
      agentId,
      taskType: taskType || "manual_execution",
      promptInput,
      idempotencyKey,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
