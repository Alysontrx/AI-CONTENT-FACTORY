"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bot,
  CalendarClock,
  CheckCircle2,
  DollarSign,
  Eye,
  Film,
  Layers,
  MousePointerClick,
  ShoppingBag,
  TrendingUp,
  Users,
  ArrowLeft,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/app-shell";
import { useChannelContext } from "@/components/channel-context";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Select,
} from "@/components/ui/primitives";
import { formatBRL, formatCompactNumber } from "@/lib/utils";

interface AnalyticsSummary {
  totalAccounts: number;
  activeAccounts: number;
  videosProduced: number;
  videosPendingApproval: number;
  videosPublished: number;
  publicationsScheduled: number;
  totalViews: number;
  totalFollowers: number;
  affiliateClicks: number;
  confirmedSalesCount: number;
  confirmedRevenueCents: number;
  estimatedRevenueCents: number;
  expensesCents: number;
  estimatedProfitCents: number;
}

const EMPTY_SUMMARY: AnalyticsSummary = {
  totalAccounts: 0,
  activeAccounts: 0,
  videosProduced: 0,
  videosPendingApproval: 0,
  videosPublished: 0,
  publicationsScheduled: 0,
  totalViews: 0,
  totalFollowers: 0,
  affiliateClicks: 0,
  confirmedSalesCount: 0,
  confirmedRevenueCents: 0,
  estimatedRevenueCents: 0,
  expensesCents: 0,
  estimatedProfitCents: 0,
};

export default function DashboardPage() {
  const {
    channels,
    socialAccounts,
    selectedChannelId,
    selectedSocialAccountId,
    selectedChannel,
    selectedSocialAccount,
    setSelectedChannelId,
  } = useChannelContext();
  const [days, setDays] = useState("30");
  const [summary, setSummary] = useState<AnalyticsSummary>(EMPTY_SUMMARY);
  const [dailySeries, setDailySeries] = useState<
    Array<{ metric_date: string; views: number; followers_total: number }>
  >([]);

  useEffect(() => {
    let active = true;
    async function load() {
      const params = new URLSearchParams({ days });
      if (selectedChannelId !== "all") {
        params.set("channelId", selectedChannelId);
      }
      if (selectedSocialAccountId !== "all") {
        params.set("platformAccountId", selectedSocialAccountId);
      }
      const res = await fetch(`/api/analytics?${params.toString()}`);
      if (!res.ok || !active) return;
      const data = await res.json();
      if (!active) return;
      setSummary(data.summary ?? EMPTY_SUMMARY);
      setDailySeries(data.dailySeries ?? []);
    }
    load();
    return () => {
      active = false;
    };
  }, [selectedChannelId, selectedSocialAccountId, days]);

  const kpis = [
    { label: "Total de Contas", value: String(summary.totalAccounts || channels.length), icon: Layers },
    { label: "Contas Ativas", value: String(summary.activeAccounts || channels.filter((c) => c.status === "active").length), icon: CheckCircle2 },
    { label: "Vídeos Produzidos", value: String(summary.videosProduced), icon: Film },
    { label: "Aguardando Aprovação", value: String(summary.videosPendingApproval), icon: CheckCircle2 },
    { label: "Vídeos Publicados", value: String(summary.videosPublished), icon: TrendingUp },
    { label: "Agendados", value: String(summary.publicationsScheduled), icon: CalendarClock },
    { label: "Visualizações Totais", value: formatCompactNumber(summary.totalViews), icon: Eye },
    { label: "Seguidores", value: formatCompactNumber(summary.totalFollowers), icon: Users },
    { label: "Cliques Afiliados", value: formatCompactNumber(summary.affiliateClicks), icon: MousePointerClick },
    { label: "Vendas Confirmadas", value: String(summary.confirmedSalesCount), icon: ShoppingBag },
    { label: "Receita Confirmada", value: formatBRL(summary.confirmedRevenueCents), icon: DollarSign },
    { label: "Receita Estimada", value: formatBRL(summary.estimatedRevenueCents), icon: DollarSign },
    { label: "Despesas", value: formatBRL(summary.expensesCents), icon: DollarSign },
    { label: "Lucro Estimado", value: formatBRL(summary.estimatedProfitCents), icon: BarChart3 },
  ];

  return (
    <AppShell
      title={
        selectedSocialAccount
          ? `Perfil Social — ${selectedSocialAccount.profile_name || selectedSocialAccount.platform.toUpperCase()}`
          : selectedChannel
          ? `Nicho — ${selectedChannel.name}`
          : `Dashboard Consolidado (${socialAccounts.length} Perfis Sociais)`
      }
      subtitle={
        selectedChannel
          ? `${selectedChannel.niche || "Nicho a definir"} • ${selectedChannel.main_objective || "Objetivo não definido"}`
          : "Visão consolidada sem misturar identidades, memórias ou métricas de contas diferentes."
      }
      actions={
        <div className="flex items-center gap-2">
          {selectedChannel && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedChannelId("all")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao Dashboard Geral
            </Button>
          )}
          <Select value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
          </Select>
        </div>
      }
    >
      {/* Individual Channel Identity Banner */}
      {selectedChannel && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="h-10 w-10 rounded-lg flex items-center justify-center font-bold text-white"
                style={{
                  backgroundColor:
                    selectedChannel.color_palette?.primary || "#6366f1",
                }}
              >
                {selectedChannel.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold">{selectedChannel.name}</h2>
                  <Badge tone="info">{selectedChannel.posting_frequency}</Badge>
                  {selectedChannel.is_affiliate_enabled && (
                    <Badge tone="warning">Afiliados Ativo</Badge>
                  )}
                </div>
                <p className="text-xs text-zinc-400">
                  Tom: {selectedChannel.tone_of_voice || "—"} • Público:{" "}
                  {selectedChannel.target_audience || "—"}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/agentes">
                <Button variant="secondary" size="sm">
                  <Bot className="h-3.5 w-3.5" /> Agentes
                </Button>
              </Link>
              <Link href="/producao">
                <Button variant="secondary" size="sm">
                  <Film className="h-3.5 w-3.5" /> Produção
                </Button>
              </Link>
              <Link href="/aprovacoes">
                <Button variant="secondary" size="sm">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Aprovações
                </Button>
              </Link>
              <Link href="/agendamento">
                <Button variant="secondary" size="sm">
                  <CalendarClock className="h-3.5 w-3.5" /> Calendário
                </Button>
              </Link>
              <Link href="/afiliados">
                <Button variant="secondary" size="sm">
                  <ShoppingBag className="h-3.5 w-3.5" /> Afiliados
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-zinc-400">
                  <span className="text-[11px] font-medium truncate">
                    {kpi.label}
                  </span>
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                </div>
                <p className="mt-2 text-lg font-semibold tracking-tight text-zinc-50">
                  {kpi.value}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold">Visualizações por Período</h3>
            <p className="text-xs text-zinc-400">
              Dados reais registrados em <code>analytics_daily</code>
            </p>
          </CardHeader>
          <CardContent>
            {dailySeries.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="Sem métricas de visualizações ainda"
                description="Quando as plataformas conectadas ou registros manuais enviarem dados reais, o gráfico será exibido aqui."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis dataKey="metric_date" stroke="#71717a" fontSize={11} />
                    <YAxis stroke="#71717a" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#18181b",
                        borderColor: "#27272a",
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="views"
                      stroke="#6366f1"
                      fill="#6366f1"
                      fillOpacity={0.2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold">Contas no Workspace</h3>
            <p className="text-xs text-zinc-400">
              Clique em uma conta para isolar completamente o painel
            </p>
          </CardHeader>
          <CardContent>
            {channels.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="Nenhuma conta carregada"
                description="Faça login com o Supabase configurado para provisionar automaticamente os 5 perfis iniciais."
              />
            ) : (
              <div className="space-y-2">
                {channels.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{
                          backgroundColor: ch.color_palette?.primary || "#6366f1",
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-100 truncate">
                          {ch.name}
                        </p>
                        <p className="text-xs text-zinc-500 truncate">
                          {ch.niche || "Disponível para configurar"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          ch.status === "active"
                            ? "success"
                            : ch.status === "paused"
                            ? "warning"
                            : "default"
                        }
                      >
                        {ch.status}
                      </Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedChannelId(ch.id)}
                      >
                        Abrir
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
