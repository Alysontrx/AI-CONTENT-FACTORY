"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, UserPlus } from "lucide-react";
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
} from "@/components/ui/primitives";
import type { TelegramUser, VideoApproval } from "@/lib/types/database";

export default function AprovacoesPage() {
  const { socialAccounts, selectedChannelId } = useChannelContext();
  const [approvals, setApprovals] = useState<
    Array<
      VideoApproval & {
        channels?: { name: string; niche: string };
        videos?: { title: string; current_version: number };
      }
    >
  >([]);
  const [tgUsers, setTgUsers] = useState<TelegramUser[]>([]);
  const [newTgId, setNewTgId] = useState("");
  const [newTgName, setNewTgName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const qs =
      selectedChannelId !== "all" ? `?channelId=${selectedChannelId}` : "";
    const [appRes, usrRes] = await Promise.all([
      fetch(`/api/approvals${qs}`),
      fetch("/api/telegram/users"),
    ]);
    if (appRes.ok) {
      const d = await appRes.json();
      setApprovals(d.approvals ?? []);
    }
    if (usrRes.ok) {
      const d = await usrRes.json();
      setTgUsers(d.users ?? []);
    }
  }, [selectedChannelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function decide(
    approvalId: string,
    decision: "approve" | "reject" | "changes" | "approve_one" | "reject_one",
    platformAccountId?: string
  ) {
    setFeedback(null);
    const reason =
      decision === "reject" || decision === "changes" || decision === "reject_one"
        ? window.prompt("Informe o motivo ou alterações solicitadas:") || ""
        : undefined;

    const res = await fetch("/api/approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalId, decision, platformAccountId, reason }),
    });
    const data = await res.json();
    setFeedback(data.message || data.error);
    await loadData();
  }

  async function addTelegramUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/telegram/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        telegram_user_id: Number(newTgId),
        display_name: newTgName,
        is_authorized: true,
        role: "approver",
      }),
    });
    if (res.ok) {
      setNewTgId("");
      setNewTgName("");
      await loadData();
    }
  }

  return (
    <AppShell
      title="Central de Aprovações & Telegram"
      subtitle="Nenhuma publicação é executada sem aprovação explícita vinculada ao vídeo, versão e plataformas."
    >
      {feedback && (
        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-200">
            Solicitações de Aprovação
          </h2>
          {approvals.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Nenhuma solicitação de aprovação"
              description="Envie um vídeo finalizado na aba Produção & Vídeos para iniciar o fluxo de aprovação no Telegram."
            />
          ) : (
            approvals.map((ap) => (
              <Card key={ap.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        {ap.videos?.title ?? ap.video_id}
                      </span>
                      <Badge
                        tone={
                          ap.status === "approved"
                            ? "success"
                            : ap.status === "pending"
                            ? "warning"
                            : "danger"
                        }
                      >
                        {ap.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">
                      Conta: {ap.channels?.name ?? ap.channel_id} • Versão v
                      {ap.version_number} • Destinos:{" "}
                      {(ap.requested_platforms || []).join(", ")}
                    </p>
                  </div>
                  {ap.status === "pending" && (
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          onClick={() => decide(ap.id, "approve")}
                        >
                          Aprovar Todos
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => decide(ap.id, "changes")}
                        >
                          Solicitar Alterações
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => decide(ap.id, "reject")}
                        >
                          Rejeitar Todos
                        </Button>
                      </div>
                      {(ap.requested_platform_account_ids ?? []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {(ap.requested_platform_account_ids ?? []).map((accId) => {
                            const acc = socialAccounts.find((s) => s.id === accId);
                            const label = acc
                              ? `${acc.platform.toUpperCase()}`
                              : accId.slice(0, 6);
                            const dec = ap.platform_decisions?.[accId] ?? "pending";
                            return (
                              <div
                                key={accId}
                                className="flex items-center gap-1 rounded border border-zinc-800 px-2 py-1 text-[11px]"
                              >
                                <span className="text-zinc-300">{label}: {dec}</span>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => decide(ap.id, "approve_one", accId)}
                                >
                                  ✅
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => decide(ap.id, "reject_one", accId)}
                                >
                                  ❌
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Aprovadores Autorizados (Telegram)
            </h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={addTelegramUser} className="space-y-2">
              <Input
                required
                type="number"
                placeholder="Telegram User ID (ex: 123456789)"
                value={newTgId}
                onChange={(e) => setNewTgId(e.target.value)}
              />
              <Input
                required
                placeholder="Nome do aprovador"
                value={newTgName}
                onChange={(e) => setNewTgName(e.target.value)}
              />
              <Button type="submit" size="sm" className="w-full">
                <UserPlus className="h-3.5 w-3.5" /> Autorizar Usuário
              </Button>
            </form>

            <div className="space-y-2 pt-2 border-t border-zinc-800">
              {tgUsers.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Nenhum usuário do Telegram autorizado ainda.
                </p>
              ) : (
                tgUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-zinc-200">{u.display_name}</p>
                      <p className="text-[11px] text-zinc-500">
                        ID: {u.telegram_user_id}
                      </p>
                    </div>
                    <Badge tone={u.is_authorized ? "success" : "danger"}>
                      {u.is_authorized ? "Autorizado" : "Bloqueado"}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
