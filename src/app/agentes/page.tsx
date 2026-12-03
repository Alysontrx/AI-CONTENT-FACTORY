"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bot, Play, Sparkles, Settings2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useChannelContext } from "@/components/channel-context";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Input,
  Textarea,
} from "@/components/ui/primitives";
import type { AIAgent, AgentExecution } from "@/lib/types/database";

export default function AgentesPage() {
  const { channels, selectedChannelId, selectedChannel } = useChannelContext();
  const targetChannelId =
    selectedChannelId !== "all" ? selectedChannelId : channels[0]?.id ?? "";

  const [agents, setAgents] = useState<AIAgent[]>([]);
  const [executions, setExecutions] = useState<AgentExecution[]>([]);
  const [editing, setEditing] = useState<AIAgent | null>(null);
  const [topic, setTopic] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!targetChannelId) return;
    const res = await fetch(`/api/agents?channelId=${targetChannelId}`);
    if (!res.ok) return;
    const data = await res.json();
    setAgents(data.agents ?? []);
    setExecutions(data.executions ?? []);
  }, [targetChannelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function toggleAgent(agent: AIAgent) {
    await fetch("/api/agents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: agent.id,
        channelId: agent.channel_id,
        is_active: !agent.is_active,
      }),
    });
    await loadData();
  }

  async function runSingleAgent(agent: AIAgent) {
    setRunningId(agent.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/agents/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: agent.channel_id,
          agentId: agent.id,
          promptInput:
            topic ||
            `Execute sua função (${agent.role}) exclusivamente para esta conta.`,
        }),
      });
      const data = await res.json();
      setFeedback(
        data.message ||
          (data.status === "completed"
            ? `Agente "${agent.name}" executado com sucesso.`
            : data.error)
      );
      await loadData();
    } finally {
      setRunningId(null);
    }
  }

  async function runFullChain() {
    if (!targetChannelId) return;
    setRunningId("chain");
    setFeedback(null);
    try {
      const res = await fetch("/api/agents/chain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: targetChannelId,
          topic: topic || undefined,
        }),
      });
      const data = await res.json();
      const firstIssue = (data.steps ?? []).find(
        (s: { status: string; message?: string }) => s.status !== "completed"
      );
      setFeedback(
        firstIssue?.message ||
          `Cadeia de produção executada (${data.steps?.length ?? 0} etapas).`
      );
      await loadData();
    } finally {
      setRunningId(null);
    }
  }

  async function saveAgentEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    await fetch("/api/agents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: editing.id,
        channelId: editing.channel_id,
        name: editing.name,
        model: editing.model,
        temperature: Number(editing.temperature),
        system_prompt: editing.system_prompt,
      }),
    });
    setEditing(null);
    await loadData();
  }

  const activeChannelName =
    selectedChannel?.name ??
    channels.find((c) => c.id === targetChannelId)?.name ??
    "Nenhuma conta";

  return (
    <AppShell
      title={`Agentes de IA — ${activeChannelName}`}
      subtitle="Equipe de 10 agentes isolados por conta. Memória e histórico nunca são compartilhados entre contas."
      actions={
        <div className="flex items-center gap-2">
          <Input
            className="w-64"
            placeholder="Tema / pauta opcional..."
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
          <Button
            onClick={runFullChain}
            disabled={!targetChannelId || runningId === "chain"}
          >
            <Sparkles className="h-4 w-4" />
            {runningId === "chain" ? "Executando..." : "Executar Cadeia Completa"}
          </Button>
        </div>
      }
    >
      {feedback && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {feedback}
        </div>
      )}

      {agents.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="Nenhum agente carregado"
          description="Selecione uma conta com Supabase configurado para visualizar e configurar os 10 agentes independentes."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map((agent) => (
            <Card key={agent.id}>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{agent.name}</h3>
                  <p className="text-[11px] text-zinc-400">
                    Função: <code>{agent.role}</code> • Modelo:{" "}
                    <code>{agent.model}</code> • Temp: {agent.temperature}
                  </p>
                </div>
                <Badge
                  tone={
                    agent.status === "idle"
                      ? "success"
                      : agent.status === "integration_pending"
                      ? "warning"
                      : agent.status === "error"
                      ? "danger"
                      : "default"
                  }
                >
                  {agent.status}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="line-clamp-2 text-zinc-400">{agent.system_prompt}</p>
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>
                    Sucessos: {agent.success_count} | Falhas: {agent.failure_count}
                  </span>
                  <span>
                    Última execução:{" "}
                    {agent.last_run_at
                      ? new Date(agent.last_run_at).toLocaleString("pt-BR")
                      : "Nunca"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-zinc-800/70">
                  <Button
                    size="sm"
                    onClick={() => runSingleAgent(agent)}
                    disabled={!agent.is_active || runningId === agent.id}
                  >
                    <Play className="h-3.5 w-3.5" />
                    {runningId === agent.id ? "Executando..." : "Executar"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditing(agent)}
                  >
                    <Settings2 className="h-3.5 w-3.5" /> Configurar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toggleAgent(agent)}
                  >
                    {agent.is_active ? "Desativar" : "Ativar"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Logs de Execução */}
      <Card>
        <CardHeader>
          <h3 className="text-sm font-semibold">Histórico de Execuções (Conta Isolada)</h3>
        </CardHeader>
        <CardContent>
          {executions.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Nenhuma execução registrada ainda para esta conta.
            </p>
          ) : (
            <div className="space-y-2">
              {executions.map((ex) => (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-zinc-200">
                      Status: {ex.status}
                    </span>
                    {ex.error_message && (
                      <p className="text-amber-300 mt-0.5">{ex.error_message}</p>
                    )}
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {new Date(ex.created_at).toLocaleString("pt-BR")} •{" "}
                    {ex.tokens_used} tokens
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader>
              <h2 className="text-sm font-semibold">Configurar {editing.name}</h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveAgentEdit} className="space-y-3">
                <div>
                  <label className="text-xs text-zinc-400">Nome</label>
                  <Input
                    value={editing.name}
                    onChange={(e) =>
                      setEditing({ ...editing, name: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-zinc-400">Modelo</label>
                    <Input
                      value={editing.model}
                      onChange={(e) =>
                        setEditing({ ...editing, model: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Temperatura</label>
                    <Input
                      type="number"
                      step="0.05"
                      min="0"
                      max="2"
                      value={editing.temperature}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          temperature: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">
                    Instruções de Sistema (System Prompt)
                  </label>
                  <Textarea
                    rows={5}
                    value={editing.system_prompt}
                    onChange={(e) =>
                      setEditing({ ...editing, system_prompt: e.target.value })
                    }
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setEditing(null)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Salvar</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
