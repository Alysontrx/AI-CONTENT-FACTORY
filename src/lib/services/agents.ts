import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIAgent, AgentExecution } from "@/lib/types/database";

export const updateAgentSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  system_prompt: z.string().min(5).max(8000).optional(),
  model: z.string().min(2).max(80).optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(128).max(16384).optional(),
  is_active: z.boolean().optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
});

export const AGENT_ROLE_LABELS: Record<string, string> = {
  researcher: "1. Pesquisador",
  strategist: "2. Estrategista",
  scriptwriter: "3. Roteirista",
  creative_director: "4. Diretor Criativo",
  producer: "5. Produtor",
  narrator: "6. Narrador",
  editor: "7. Editor",
  reviewer: "8. Revisor",
  publisher: "9. Publicador",
  analyst: "10. Analista",
};

export function hasConfiguredAIProvider(model: string): {
  configured: boolean;
  provider: "openai" | "anthropic";
} {
  if (model.startsWith("claude")) {
    return {
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      provider: "anthropic",
    };
  }
  return {
    configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
    provider: "openai",
  };
}

export async function listAgentsByChannel(
  supabase: SupabaseClient,
  channelId: string
): Promise<AIAgent[]> {
  const { data, error } = await supabase
    .from("ai_agents")
    .select("*")
    .eq("channel_id", channelId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Erro ao listar agentes: ${error.message}`);
  return (data ?? []) as AIAgent[];
}

export async function updateAgentConfig(
  supabase: SupabaseClient,
  agentId: string,
  channelId: string,
  input: z.infer<typeof updateAgentSchema>
): Promise<AIAgent> {
  const parsed = updateAgentSchema.parse(input);
  const updateData: Record<string, unknown> = { ...parsed };
  if (typeof parsed.is_active === "boolean") {
    updateData.status = parsed.is_active ? "idle" : "disabled";
  }

  const { data, error } = await supabase
    .from("ai_agents")
    .update(updateData)
    .eq("id", agentId)
    .eq("channel_id", channelId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Erro ao atualizar agente: ${error?.message ?? "não encontrado"}`);
  }

  return data as AIAgent;
}

export async function listAgentExecutions(
  supabase: SupabaseClient,
  channelId: string,
  agentId?: string,
  limit = 30
): Promise<AgentExecution[]> {
  let query = supabase
    .from("agent_executions")
    .select("*")
    .eq("channel_id", channelId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (agentId) {
    query = query.eq("agent_id", agentId);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Erro ao listar execuções: ${error.message}`);
  return (data ?? []) as AgentExecution[];
}

/**
 * Enqueues and executes an isolated agent task for a specific channel_id.
 * Never loads memory or context from any other channel.
 * Never simulates AI output when API keys are missing; sets status to 'integration_pending'.
 */
export async function runAgentTask(
  supabase: SupabaseClient,
  params: {
    channelId: string;
    agentId: string;
    taskType: string;
    promptInput: string;
    productionRunId?: string;
    idempotencyKey?: string;
  }
) {
  // 1. Fetch agent strictly scoped to channelId
  const { data: agent, error: agentError } = await supabase
    .from("ai_agents")
    .select("*")
    .eq("id", params.agentId)
    .eq("channel_id", params.channelId)
    .single();

  if (agentError || !agent) {
    throw new Error("Agente não encontrado para esta conta.");
  }

  if (!agent.is_active) {
    throw new Error(`O agente "${agent.name}" está desativado.`);
  }

  // 2. Fetch channel details (isolated)
  const { data: channel, error: channelError } = await supabase
    .from("channels")
    .select("id, name, niche, subniche, target_audience, tone_of_voice, main_objective, is_affiliate_enabled")
    .eq("id", params.channelId)
    .single();

  if (channelError || !channel) {
    throw new Error("Conta não encontrada.");
  }

  // 3. Create task in agent_tasks queue
  const { data: task, error: taskError } = await supabase
    .from("agent_tasks")
    .insert({
      channel_id: params.channelId,
      agent_id: params.agentId,
      production_run_id: params.productionRunId ?? null,
      task_type: params.taskType,
      status: "queued",
      payload: { promptInput: params.promptInput },
      attempts: 1,
      idempotency_key: params.idempotencyKey ?? null,
    })
    .select("*")
    .single();

  if (taskError || !task) {
    throw new Error(`Erro ao enfileirar tarefa: ${taskError?.message}`);
  }

  // 4. Check AI provider configuration — NEVER simulate AI!
  const providerCheck = hasConfiguredAIProvider(agent.model);
  if (!providerCheck.configured) {
    const pendingMessage =
      providerCheck.provider === "anthropic"
        ? "Integração pendente: configure ANTHROPIC_API_KEY no servidor para executar este modelo."
        : "Integração pendente: configure OPENAI_API_KEY no servidor para executar este modelo.";

    await supabase
      .from("agent_tasks")
      .update({
        status: "integration_pending",
        last_error: pendingMessage,
      })
      .eq("id", task.id);

    await supabase
      .from("ai_agents")
      .update({ status: "integration_pending" })
      .eq("id", agent.id)
      .eq("channel_id", params.channelId);

    const { data: execution } = await supabase
      .from("agent_executions")
      .insert({
        agent_id: agent.id,
        channel_id: params.channelId,
        task_id: task.id,
        status: "integration_pending",
        input_payload: { promptInput: params.promptInput },
        error_message: pendingMessage,
        completed_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    return {
      status: "integration_pending" as const,
      message: pendingMessage,
      taskId: task.id,
      execution,
    };
  }

  // 5. Mark running and load ONLY this agent + channel's isolated memory
  const startedAt = Date.now();
  await supabase
    .from("agent_tasks")
    .update({ status: "running", locked_at: new Date().toISOString() })
    .eq("id", task.id);

  await supabase
    .from("ai_agents")
    .update({ status: "running" })
    .eq("id", agent.id)
    .eq("channel_id", params.channelId);

  const { data: memoryRows } = await supabase
    .from("agent_memory")
    .select("memory_key, content")
    .eq("channel_id", params.channelId)
    .eq("agent_id", agent.id)
    .order("importance", { ascending: false })
    .limit(5);

  const memoryContext =
    memoryRows && memoryRows.length > 0
      ? `\n\nMemória isolada da conta:\n${JSON.stringify(memoryRows)}`
      : "";

  const systemContent = `${agent.system_prompt}\n\nContexto exclusivo da conta "${channel.name}":\n- Nicho: ${channel.niche || "Não definido"}\n- Subnicho: ${channel.subniche || "Não definido"}\n- Público-alvo: ${channel.target_audience || "Não definido"}\n- Tom: ${channel.tone_of_voice || "Neutro"}\n- Objetivo: ${channel.main_objective || "Crescimento"}${memoryContext}`;

  try {
    let outputText = "";
    let tokensUsed = 0;

    if (providerCheck.provider === "openai") {
      const baseUrl = (
        process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
      ).replace(/\/+$/, "");
      const modelToUse =
        process.env.OPENAI_DEFAULT_MODEL?.trim() || agent.model;

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: modelToUse,
          temperature: Number(agent.temperature),
          max_tokens: agent.max_tokens,
          messages: [
            { role: "system", content: systemContent },
            { role: "user", content: params.promptInput },
          ],
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`OpenAI API ${response.status}: ${errBody}`);
      }

      const json = await response.json();
      outputText = json.choices?.[0]?.message?.content ?? "";
      tokensUsed = json.usage?.total_tokens ?? 0;
    } else {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": process.env.ANTHROPIC_API_KEY!,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: agent.model,
          max_tokens: agent.max_tokens,
          temperature: Number(agent.temperature),
          system: systemContent,
          messages: [{ role: "user", content: params.promptInput }],
        }),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`Anthropic API ${response.status}: ${errBody}`);
      }

      const json = await response.json();
      outputText = json.content?.[0]?.text ?? "";
      tokensUsed =
        (json.usage?.input_tokens ?? 0) + (json.usage?.output_tokens ?? 0);
    }

    const durationMs = Date.now() - startedAt;
    const estimatedCostUsd = Number(((tokensUsed / 1_000_000) * 0.6).toFixed(6));

    await supabase
      .from("agent_tasks")
      .update({
        status: "completed",
        result: { text: outputText, tokensUsed },
        locked_at: null,
      })
      .eq("id", task.id);

    await supabase
      .from("ai_agents")
      .update({
        status: "idle",
        last_run_at: new Date().toISOString(),
        success_count: (agent.success_count ?? 0) + 1,
      })
      .eq("id", agent.id)
      .eq("channel_id", params.channelId);

    const { data: execution } = await supabase
      .from("agent_executions")
      .insert({
        agent_id: agent.id,
        channel_id: params.channelId,
        task_id: task.id,
        status: "completed",
        input_payload: { promptInput: params.promptInput },
        output_payload: { text: outputText },
        tokens_used: tokensUsed,
        cost_usd: estimatedCostUsd,
        duration_ms: durationMs,
        completed_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    return {
      status: "completed" as const,
      taskId: task.id,
      outputText,
      execution,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const errorMessage = err instanceof Error ? err.message : "Erro desconhecido";

    await supabase
      .from("agent_tasks")
      .update({
        status: "failed",
        last_error: errorMessage,
        next_retry_at: new Date(Date.now() + 60_000).toISOString(),
        locked_at: null,
      })
      .eq("id", task.id);

    await supabase
      .from("ai_agents")
      .update({
        status: "error",
        last_run_at: new Date().toISOString(),
        failure_count: (agent.failure_count ?? 0) + 1,
      })
      .eq("id", agent.id)
      .eq("channel_id", params.channelId);

    const { data: execution } = await supabase
      .from("agent_executions")
      .insert({
        agent_id: agent.id,
        channel_id: params.channelId,
        task_id: task.id,
        status: "failed",
        input_payload: { promptInput: params.promptInput },
        error_message: errorMessage,
        duration_ms: durationMs,
        completed_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    return {
      status: "failed" as const,
      message: errorMessage,
      taskId: task.id,
      execution,
    };
  }
}
