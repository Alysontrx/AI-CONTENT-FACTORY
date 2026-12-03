import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runAgentTask } from "@/lib/services/agents";

const CHAIN_ORDER = [
  "researcher",
  "strategist",
  "scriptwriter",
  "creative_director",
  "producer",
  "narrator",
  "editor",
  "reviewer",
] as const;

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
    const { channelId, topic } = body;

    if (!channelId) {
      return NextResponse.json(
        { error: "channelId é obrigatório para executar a cadeia de produção." },
        { status: 400 }
      );
    }

    const { data: agents, error } = await supabase
      .from("ai_agents")
      .select("*")
      .eq("channel_id", channelId);

    if (error || !agents) {
      return NextResponse.json(
        { error: "Falha ao carregar equipe de agentes da conta." },
        { status: 500 }
      );
    }

    const productionRunId = crypto.randomUUID();
    const results: Array<{ role: string; status: string; message?: string }> = [];
    let previousOutput = topic || "Gerar pauta e roteiro inédito alinhado ao nicho da conta.";

    for (const role of CHAIN_ORDER) {
      const agent = agents.find((a) => a.role === role);
      if (!agent || !agent.is_active) {
        results.push({ role, status: "skipped" });
        continue;
      }

      const res = await runAgentTask(supabase, {
        channelId,
        agentId: agent.id,
        taskType: `chain_${role}`,
        promptInput: previousOutput,
        productionRunId,
      });

      results.push({
        role,
        status: res.status,
        message: "message" in res ? res.message : undefined,
      });

      if (res.status !== "completed") {
        // Stop chain cleanly on integration_pending or error without affecting other accounts
        break;
      }

      if (res.outputText) {
        previousOutput = res.outputText;
      }
    }

    return NextResponse.json({
      productionRunId,
      channelId,
      steps: results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
