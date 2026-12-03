"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Link2Off, Plus, Share2 } from "lucide-react";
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
} from "@/components/ui/primitives";
import type { ChannelPlatformAccount, Publication } from "@/lib/types/database";

interface PlatformCap {
  platform: string;
  label: string;
  oauthConfigured: boolean;
  requiredEnvVars: string[];
  officialLimitations: string;
}

export default function AgendamentoPage() {
  const { channels, selectedChannelId, refreshChannels } = useChannelContext();
  const [accounts, setAccounts] = useState<
    Array<ChannelPlatformAccount & { channels?: { name: string; niche: string } }>
  >([]);
  const [capabilities, setCapabilities] = useState<PlatformCap[]>([]);
  const [showAddProfile, setShowAddProfile] = useState(false);
  const [newProfile, setNewProfile] = useState({
    channel_id: "",
    platform: "tiktok" as "tiktok" | "instagram" | "youtube",
    profile_name: "",
  });
  const [publications, setPublications] = useState<
    Array<
      Publication & {
        channels?: { name: string };
        videos?: { title: string; current_version: number };
      }
    >
  >([]);

  const loadData = useCallback(async () => {
    const qs =
      selectedChannelId !== "all" ? `?channelId=${selectedChannelId}` : "";
    const [platRes, pubRes] = await Promise.all([
      fetch(`/api/platforms${qs}`),
      fetch(`/api/publications${qs}`),
    ]);
    if (platRes.ok) {
      const d = await platRes.json();
      setAccounts(d.accounts ?? []);
      setCapabilities(d.capabilities ?? []);
    }
    if (pubRes.ok) {
      const d = await pubRes.json();
      setPublications(d.publications ?? []);
    }
  }, [selectedChannelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function cancelPublication(publicationId: string) {
    await fetch("/api/publications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicationId, action: "cancel" }),
    });
    await loadData();
  }

  async function handleAddProfile(e: React.FormEvent) {
    e.preventDefault();
    const channelId =
      newProfile.channel_id ||
      (selectedChannelId !== "all" ? selectedChannelId : channels[0]?.id);
    if (!channelId) return;
    const res = await fetch("/api/platforms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel_id: channelId,
        platform: newProfile.platform,
        profile_name: newProfile.profile_name,
      }),
    });
    if (res.ok) {
      setShowAddProfile(false);
      setNewProfile({ channel_id: "", platform: "tiktok", profile_name: "" });
      await loadData();
      await refreshChannels();
    }
  }

  return (
    <AppShell
      title="Perfis Sociais & Agendamento"
      subtitle="6 perfis iniciais (3 TikTok + 3 Instagram) distribuídos nos 3 nichos editoriais, expansível para novos perfis."
      actions={
        <Button onClick={() => setShowAddProfile(true)}>
          <Plus className="h-4 w-4" /> Adicionar Perfil Social
        </Button>
      }
    >
      {/* Platform Capabilities & OAuth Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {capabilities.map((cap) => {
          const connectedCount = accounts.filter(
            (a) => a.platform === cap.platform && a.status === "connected"
          ).length;

          return (
            <Card key={cap.platform}>
              <CardHeader className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                  <Share2 className="h-4 w-4 text-indigo-400" />
                  <h3 className="text-sm font-semibold">{cap.label}</h3>
                </div>
                <Badge tone={cap.oauthConfigured ? "success" : "warning"}>
                  {cap.oauthConfigured ? "OAuth Configurado" : "Credenciais Pendentes"}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-zinc-400">
                <p>Perfis conectados neste filtro: {connectedCount}</p>
                <p className="text-[11px] text-zinc-500">
                  {cap.officialLimitations}
                </p>
                {!cap.oauthConfigured && (
                  <p className="text-[11px] text-amber-300">
                    Requer: {cap.requiredEnvVars.join(", ")}
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Connected Platform Slots */}
      {accounts.length > 0 && (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold">
              Perfis Sociais ({accounts.length}) — Conexão Independente por Perfil
            </h3>
          </CardHeader>
          <CardContent className="space-y-2">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold uppercase text-indigo-300">
                    {acc.platform}
                  </span>{" "}
                  <span className="font-medium text-zinc-100">
                    {acc.profile_name || acc.channels?.name || "Perfil"}
                  </span>{" "}
                  <span className="text-zinc-500">
                    • Nicho: {acc.channels?.name ?? acc.channel_id} •{" "}
                    {acc.account_handle || "Nenhum perfil OAuth conectado"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    tone={acc.status === "connected" ? "success" : "default"}
                  >
                    {acc.status}
                  </Badge>
                  {acc.status === "connected" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await fetch(`/api/platforms?id=${acc.id}`, {
                          method: "DELETE",
                        });
                        await loadData();
                      }}
                    >
                      <Link2Off className="h-3.5 w-3.5" /> Desconectar
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Scheduled Publications */}
      <Card>
        <CardHeader>
          <h3 className="text-sm font-semibold">Fila & Calendário de Publicações</h3>
        </CardHeader>
        <CardContent>
          {publications.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Nenhuma publicação agendada"
              description="Apenas vídeos explicitamente aprovados no Telegram entram nesta fila de publicação."
            />
          ) : (
            <div className="space-y-2">
              {publications.map((pub) => (
                <div
                  key={pub.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {pub.videos?.title ?? pub.video_id}
                    </p>
                    <p className="text-zinc-400">
                      Conta: {pub.channels?.name ?? pub.channel_id} • Agendado para:{" "}
                      {new Date(pub.scheduled_for).toLocaleString("pt-BR")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      tone={
                        pub.status === "published"
                          ? "success"
                          : pub.status === "scheduled"
                          ? "info"
                          : "danger"
                      }
                    >
                      {pub.status}
                    </Badge>
                    {pub.status === "scheduled" && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => cancelPublication(pub.id)}
                      >
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {showAddProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <h2 className="text-sm font-semibold">Adicionar Novo Perfil Social</h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddProfile} className="space-y-3">
                <div>
                  <label className="text-xs text-zinc-400">Nicho Editorial</label>
                  <Select
                    className="w-full"
                    value={
                      newProfile.channel_id ||
                      (selectedChannelId !== "all" ? selectedChannelId : channels[0]?.id || "")
                    }
                    onChange={(e) =>
                      setNewProfile({ ...newProfile, channel_id: e.target.value })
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
                  <label className="text-xs text-zinc-400">Plataforma</label>
                  <Select
                    className="w-full"
                    value={newProfile.platform}
                    onChange={(e) =>
                      setNewProfile({
                        ...newProfile,
                        platform: e.target.value as "tiktok" | "instagram" | "youtube",
                      })
                    }
                  >
                    <option value="tiktok">TikTok</option>
                    <option value="instagram">Instagram Reels</option>
                    <option value="youtube">YouTube Shorts</option>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Nome do Perfil *</label>
                  <Input
                    required
                    placeholder="Ex: TikTok Secundário — Tecnologia"
                    value={newProfile.profile_name}
                    onChange={(e) =>
                      setNewProfile({ ...newProfile, profile_name: e.target.value })
                    }
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setShowAddProfile(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Criar Perfil</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
