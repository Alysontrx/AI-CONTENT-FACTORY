import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  listAgentExecutions,
  listAgentsByChannel,
  updateAgentConfig,
  updateAgentSchema,
} from "@/lib/services/agents";

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const channelId = searchParams.get("channelId");
    const agentId = searchParams.get("agentId") ?? undefined;

    if (!channelId) {
      return NextResponse.json(
        { error: "channelId é obrigatório." },
        { status: 400 }
      );
    }

    const [agents, executions] = await Promise.all([
      listAgentsByChannel(supabase, channelId),
      listAgentExecutions(supabase, channelId, agentId, 30),
    ]);

    return NextResponse.json({ agents, executions });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await request.json();
    const { agentId, channelId, ...rest } = body;
    if (!agentId || !channelId) {
      return NextResponse.json(
        { error: "agentId e channelId são obrigatórios." },
        { status: 400 }
      );
    }

    const parsed = updateAgentSchema.safeParse(rest);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Configuração inválida", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const agent = await updateAgentConfig(supabase, agentId, channelId, parsed.data);
    return NextResponse.json({ agent });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
