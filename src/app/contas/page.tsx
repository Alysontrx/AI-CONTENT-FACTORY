"use client";

import React, { useState } from "react";
import {
  Archive,
  Copy,
  Pause,
  Play,
  Plus,
  Trash2,
  Edit3,
  Layers,
} from "lucide-react";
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
  Select,
  Textarea,
} from "@/components/ui/primitives";
import type { Channel, ChannelStatus } from "@/lib/types/database";

export default function ContasPage() {
  const { channels, refreshChannels, setSelectedChannelId } = useChannelContext();
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Channel | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    username: "",
    niche: "",
    subniche: "",
    target_audience: "",
    tone_of_voice: "",
    video_style: "",
    posting_frequency: "1x/dia",
    main_objective: "",
    description: "",
    primaryColor: "#6366f1",
    status: "active" as ChannelStatus,
    is_affiliate_enabled: false,
  });

  function openNew() {
    setEditing(null);
    setForm({
      name: "",
      username: "",
      niche: "",
      subniche: "",
      target_audience: "",
      tone_of_voice: "",
      video_style: "",
      posting_frequency: "1x/dia",
      main_objective: "",
      description: "",
      primaryColor: "#6366f1",
      status: "active",
      is_affiliate_enabled: false,
    });
    setShowModal(true);
  }

  function openEdit(ch: Channel) {
    setEditing(ch);
    setForm({
      name: ch.name,
      username: ch.username || "",
      niche: ch.niche,
      subniche: ch.subniche,
      target_audience: ch.target_audience,
      tone_of_voice: ch.tone_of_voice,
      video_style: ch.video_style,
      posting_frequency: ch.posting_frequency,
      main_objective: ch.main_objective,
      description: ch.description || "",
      primaryColor: ch.color_palette?.primary || "#6366f1",
      status: ch.status,
      is_affiliate_enabled: ch.is_affiliate_enabled,
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        name: form.name,
        username: form.username || null,
        niche: form.niche,
        subniche: form.subniche,
        target_audience: form.target_audience,
        tone_of_voice: form.tone_of_voice,
        video_style: form.video_style,
        posting_frequency: form.posting_frequency,
        main_objective: form.main_objective,
        description: form.description || null,
        color_palette: {
          primary: form.primaryColor,
          secondary: "#1e293b",
          accent: form.primaryColor,
        },
        status: form.status,
        is_affiliate_enabled: form.is_affiliate_enabled,
      };

      const res = editing
        ? await fetch(`/api/channels/${editing.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch("/api/channels", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao salvar conta");

      setShowModal(false);
      setFeedback(
        editing
          ? "Conta atualizada com sucesso."
          : "Nova conta criada com 10 agentes independentes provisionados."
      );
      await refreshChannels();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  async function handleStatus(ch: Channel, status: ChannelStatus) {
    await fetch(`/api/channels/${ch.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await refreshChannels();
  }

  async function handleDuplicate(ch: Channel) {
    const res = await fetch(`/api/channels/${ch.id}/duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: `${ch.name} (Cópia)` }),
    });
    if (res.ok) {
      setFeedback(`Configurações de "${ch.name}" duplicadas em nova conta.`);
      await refreshChannels();
    }
  }

  async function handleDelete(ch: Channel) {
    if (
      !window.confirm(
        `Confirma excluir "${ch.name}"? Se houver histórico de aprovações, publicações ou vendas, a conta será arquivada com segurança.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/channels/${ch.id}`, { method: "DELETE" });
    const data = await res.json();
    setFeedback(
      data.archivedInstead
        ? data.reason
        : data.deleted
        ? `Conta "${ch.name}" excluída.`
        : data.error
    );
    await refreshChannels();
  }

  return (
    <AppShell
      title="Contas e Canais"
      subtitle="Gerencie perfis independentes, nichos, identidades visuais e expansão ilimitada de contas."
      actions={
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" /> Nova Conta
        </Button>
      }
    >
      {feedback && (
        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          {feedback}
        </div>
      )}

      {channels.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Nenhuma conta encontrada"
          description="Adicione uma nova conta ou configure o Supabase para provisionar os 5 perfis iniciais."
          action={
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" /> Adicionar Conta
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {channels.map((ch) => (
            <Card key={ch.id} className="flex flex-col justify-between">
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="h-10 w-10 rounded-lg flex items-center justify-center font-bold text-white shrink-0"
                    style={{
                      backgroundColor: ch.color_palette?.primary || "#6366f1",
                    }}
                  >
                    {ch.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold truncate">{ch.name}</h3>
                    <p className="text-xs text-zinc-400 truncate">
                      {ch.niche || "Sem nicho definido"}
                    </p>
                  </div>
                </div>
                <Badge
                  tone={
                    ch.status === "active"
                      ? "success"
                      : ch.status === "paused"
                      ? "warning"
                      : ch.status === "available"
                      ? "info"
                      : "default"
                  }
                >
                  {ch.status}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-3 text-xs text-zinc-400">
                <p className="line-clamp-2 text-zinc-300">
                  {ch.description || "Conta disponível para configuração posterior."}
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-zinc-500">Frequência:</span>{" "}
                    <span className="text-zinc-200">{ch.posting_frequency}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Afiliados:</span>{" "}
                    <span className="text-zinc-200">
                      {ch.is_affiliate_enabled ? "Sim" : "Não"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-800/70">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setSelectedChannelId(ch.id)}
                  >
                    Selecionar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openEdit(ch)}
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Editar
                  </Button>
                  {ch.status !== "active" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleStatus(ch, "active")}
                    >
                      <Play className="h-3.5 w-3.5" /> Ativar
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleStatus(ch, "paused")}
                    >
                      <Pause className="h-3.5 w-3.5" /> Pausar
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDuplicate(ch)}
                    title="Duplicar configurações"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleStatus(ch, "archived")}
                    title="Arquivar"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleDelete(ch)}
                    title="Excluir"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Card className="w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <h2 className="text-base font-semibold">
                {editing ? `Editar ${editing.name}` : "Adicionar Nova Conta"}
              </h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-zinc-400">Nome do Perfil *</label>
                    <Input
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Status</label>
                    <Select
                      className="w-full"
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value as ChannelStatus })
                      }
                    >
                      <option value="active">Ativa</option>
                      <option value="paused">Pausada</option>
                      <option value="available">Disponível</option>
                      <option value="archived">Arquivada</option>
                    </Select>
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Nicho</label>
                    <Input
                      value={form.niche}
                      onChange={(e) => setForm({ ...form, niche: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Subnicho</label>
                    <Input
                      value={form.subniche}
                      onChange={(e) =>
                        setForm({ ...form, subniche: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Tom de comunicação</label>
                    <Input
                      value={form.tone_of_voice}
                      onChange={(e) =>
                        setForm({ ...form, tone_of_voice: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Frequência</label>
                    <Input
                      value={form.posting_frequency}
                      onChange={(e) =>
                        setForm({ ...form, posting_frequency: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Objetivo Principal</label>
                  <Input
                    value={form.main_objective}
                    onChange={(e) =>
                      setForm({ ...form, main_objective: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Público-alvo</label>
                  <Input
                    value={form.target_audience}
                    onChange={(e) =>
                      setForm({ ...form, target_audience: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Descrição</label>
                  <Textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={form.is_affiliate_enabled}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          is_affiliate_enabled: e.target.checked,
                        })
                      }
                    />
                    Habilitar monetização por afiliados (exige aviso #publi)
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-zinc-400">Cor:</span>
                    <input
                      type="color"
                      value={form.primaryColor}
                      onChange={(e) =>
                        setForm({ ...form, primaryColor: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setShowModal(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? "Salvando..." : "Salvar Conta"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
