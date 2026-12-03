"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  CalendarClock,
  CheckCircle2,
  Film,
  Layers,
  LayoutDashboard,
  LogOut,
  ShoppingBag,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useChannelContext } from "@/components/channel-context";
import { Badge, Button, Select } from "@/components/ui/primitives";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/contas", label: "Contas e Canais", icon: Layers },
  { href: "/agentes", label: "Agentes de IA", icon: Bot },
  { href: "/producao", label: "Produção & Vídeos", icon: Film },
  { href: "/aprovacoes", label: "Aprovações Telegram", icon: CheckCircle2 },
  { href: "/agendamento", label: "Agendamento & Redes", icon: CalendarClock },
  { href: "/afiliados", label: "Afiliados & Receita", icon: ShoppingBag },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    channels,
    socialAccounts,
    selectedChannelId,
    selectedSocialAccountId,
    selectedChannel,
    setSelectedChannelId,
    setSelectedSocialAccountId,
    supabaseConfigured,
  } = useChannelContext();

  const visibleSocialAccounts =
    selectedChannelId === "all"
      ? socialAccounts
      : socialAccounts.filter((s) => s.channel_id === selectedChannelId);

  async function handleSignOut() {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="min-h-screen flex bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      <aside className="hidden md:flex w-64 flex-col border-r border-zinc-800/80 bg-zinc-950/90">
        <div className="flex h-14 items-center gap-2.5 border-b border-zinc-800/80 px-5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight">AI Content Factory</p>
            <p className="text-[10px] text-zinc-500">Multi-Account Studio</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-zinc-800/90 text-white"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-zinc-800/80 p-3">
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3 mb-2">
            <p className="text-[11px] font-medium text-zinc-400">Contexto Ativo</p>
            <p className="mt-0.5 text-xs font-semibold text-zinc-100 truncate">
              {selectedChannel ? selectedChannel.name : "Todas as Contas"}
            </p>
            {selectedChannel ? (
              <p className="text-[11px] text-zinc-500 truncate">
                {selectedChannel.niche || "Nicho não definido"}
              </p>
            ) : (
              <p className="text-[11px] text-zinc-500">
                {channels.length} conta(s) no workspace
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-zinc-400"
            onClick={handleSignOut}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Global Header with Account Selector */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-zinc-800/80 bg-zinc-950/85 px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            {selectedChannel && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedChannelId("all")}
                title="Voltar ao Dashboard Geral"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Geral
              </Button>
            )}
            <div className="flex items-center gap-2">
              {selectedChannel && (
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      selectedChannel.color_palette?.primary || "#6366f1",
                  }}
                />
              )}
              <Select
                aria-label="Seletor global de conta"
                value={selectedChannelId}
                onChange={(e) => setSelectedChannelId(e.target.value)}
                className="min-w-[230px] bg-zinc-900"
              >
                <option value="all">🌐 Todas as contas (Consolidado)</option>
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.status === "active"
                      ? "🟢"
                      : ch.status === "available"
                      ? "⚪"
                      : ch.status === "paused"
                      ? "🟡"
                      : "🗄️"}{" "}
                    {ch.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Seletor de perfil social"
                value={selectedSocialAccountId}
                onChange={(e) => setSelectedSocialAccountId(e.target.value)}
                className="min-w-[200px] bg-zinc-900"
              >
                <option value="all">📱 Todos os perfis ({visibleSocialAccounts.length})</option>
                {visibleSocialAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.platform.toUpperCase()} — {acc.profile_name || acc.account_handle || "Perfil"}
                  </option>
                ))}
              </Select>
            </div>
            {selectedChannel && (
              <Badge
                tone={
                  selectedChannel.status === "active"
                    ? "success"
                    : selectedChannel.status === "paused"
                    ? "warning"
                    : "default"
                }
              >
                {selectedChannel.status}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">{actions}</div>
        </header>

        {!supabaseConfigured && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-6 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Supabase não configurado:</strong> defina{" "}
              <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> e{" "}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> no arquivo <code>.env.local</code> e execute as migrations em{" "}
              <code>supabase/migrations/</code>.
            </span>
          </div>
        )}

        <main className="flex-1 p-6 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 text-sm text-zinc-400">{subtitle}</p>
              )}
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
