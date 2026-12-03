"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Film, Plus, Send } from "lucide-react";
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
import type { Video } from "@/lib/types/database";

export default function ProducaoPage() {
  const { channels, selectedChannelId } = useChannelContext();
  const [videos, setVideos] = useState<
    Array<Video & { channels?: { name: string; niche: string } }>
  >([]);
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [form, setForm] = useState({
    channel_id: "",
    title: "",
    description: "",
    caption: "",
    hashtags: "",
    duration_seconds: 45,
    affiliate_link: "",
  });

  const loadVideos = useCallback(async () => {
    const qs =
      selectedChannelId !== "all" ? `?channelId=${selectedChannelId}` : "";
    const res = await fetch(`/api/videos${qs}`);
    if (!res.ok) return;
    const data = await res.json();
    setVideos(data.videos ?? []);
  }, [selectedChannelId]);

  useEffect(() => {
    loadVideos();
  }, [loadVideos]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const channelId =
      form.channel_id ||
      (selectedChannelId !== "all" ? selectedChannelId : channels[0]?.id);
    if (!channelId) {
      setFeedback("Selecione uma conta antes de criar um vídeo.");
      return;
    }

    const res = await fetch("/api/videos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel_id: channelId,
        title: form.title,
        description: form.description,
        caption: form.caption,
        hashtags: form.hashtags
          .split(" ")
          .map((h) => h.trim())
          .filter(Boolean),
        duration_seconds: Number(form.duration_seconds),
        affiliate_link: form.affiliate_link || null,
        target_platforms: ["instagram", "tiktok", "youtube"],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error || "Erro ao criar vídeo.");
      return;
    }
    setShowCreate(false);
    setFeedback("Vídeo criado em produção (v1).");
    await loadVideos();
  }

  async function sendToTelegram(videoId: string) {
    setFeedback(null);
    const res = await fetch(`/api/videos/${videoId}/send-to-telegram`, {
      method: "POST",
    });
    const data = await res.json();
    setFeedback(
      data.message ||
        (data.telegramSent
          ? "Vídeo enviado ao Telegram para aprovação!"
          : "Aprovação criada como pendente.")
    );
    await loadVideos();
  }

  return (
    <AppShell
      title="Produção & Vídeos"
      subtitle="Pipeline independente com channel_id obrigatório, versionamento e envio para aprovação no Telegram."
      actions={
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" /> Novo Vídeo em Produção
        </Button>
      }
    >
      {feedback && (
        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          {feedback}
        </div>
      )}

      {videos.length === 0 ? (
        <EmptyState
          icon={Film}
          title="Nenhum vídeo em produção"
          description="Crie um novo vídeo associado a uma conta ou execute a cadeia de agentes para iniciar a produção."
          action={
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> Criar Vídeo
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {videos.map((v) => (
            <Card key={v.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{v.title}</h3>
                  <p className="text-xs text-zinc-400">
                    Conta: {v.channels?.name ?? v.channel_id} • v{v.current_version} •{" "}
                    {v.duration_seconds}s
                  </p>
                </div>
                <Badge
                  tone={
                    v.status === "published" || v.status === "approved"
                      ? "success"
                      : v.status === "pending_approval"
                      ? "warning"
                      : v.status === "rejected" || v.status === "failed"
                      ? "danger"
                      : "info"
                  }
                >
                  {v.status}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-zinc-400">
                <p className="line-clamp-2">{v.description || "Sem descrição"}</p>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70">
                  <span>Destinos: {(v.target_platforms || []).join(", ")}</span>
                  <Button
                    size="sm"
                    onClick={() => sendToTelegram(v.id)}
                    disabled={v.status === "published" || v.status === "scheduled"}
                  >
                    <Send className="h-3.5 w-3.5" /> Enviar p/ Telegram
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader>
              <h2 className="text-sm font-semibold">Novo Vídeo em Produção</h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-3">
                <div>
                  <label className="text-xs text-zinc-400">Conta (Obrigatório)</label>
                  <Select
                    className="w-full"
                    value={
                      form.channel_id ||
                      (selectedChannelId !== "all" ? selectedChannelId : channels[0]?.id || "")
                    }
                    onChange={(e) =>
                      setForm({ ...form, channel_id: e.target.value })
                    }
                  >
                    {channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Título *</label>
                  <Input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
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
                <div>
                  <label className="text-xs text-zinc-400">Legenda</label>
                  <Textarea
                    rows={2}
                    value={form.caption}
                    onChange={(e) =>
                      setForm({ ...form, caption: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-zinc-400">Duração (segundos)</label>
                    <Input
                      type="number"
                      value={form.duration_seconds}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          duration_seconds: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Hashtags</label>
                    <Input
                      placeholder="#curiosidades #ciencia"
                      value={form.hashtags}
                      onChange={(e) =>
                        setForm({ ...form, hashtags: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">
                    Link de Afiliado (opcional)
                  </label>
                  <Input
                    type="url"
                    placeholder="https://..."
                    value={form.affiliate_link}
                    onChange={(e) =>
                      setForm({ ...form, affiliate_link: e.target.value })
                    }
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setShowCreate(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Criar Vídeo</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
