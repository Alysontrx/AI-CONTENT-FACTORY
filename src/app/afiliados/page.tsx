"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, ShoppingBag } from "lucide-react";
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
import { formatBRL } from "@/lib/utils";
import type { AffiliateProduct } from "@/lib/types/database";

export default function AfiliadosPage() {
  const { channels, selectedChannelId } = useChannelContext();
  const [products, setProducts] = useState<
    Array<AffiliateProduct & { channels?: { name: string } }>
  >([]);
  const [clicksCount, setClicksCount] = useState(0);
  const [sales, setSales] = useState<
    Array<{ id: string; commission_cents: number; is_confirmed: boolean; status: string }>
  >([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    channel_id: "",
    name: "",
    price_brl: "0",
    commission_rate: "10",
    affiliate_program: "Amazon Associados",
    affiliate_url: "",
    source_platform: "Amazon",
  });

  const loadData = useCallback(async () => {
    const qs =
      selectedChannelId !== "all" ? `?channelId=${selectedChannelId}` : "";
    const res = await fetch(`/api/affiliates${qs}`);
    if (!res.ok) return;
    const data = await res.json();
    setProducts(data.products ?? []);
    setClicksCount(data.clicksCount ?? 0);
    setSales(data.sales ?? []);
  }, [selectedChannelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const channelId =
      form.channel_id ||
      (selectedChannelId !== "all" ? selectedChannelId : channels[0]?.id);
    if (!channelId) return;

    const res = await fetch("/api/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel_id: channelId,
        name: form.name,
        price_cents: Math.round(Number(form.price_brl) * 100),
        commission_rate: Number(form.commission_rate),
        affiliate_program: form.affiliate_program,
        affiliate_url: form.affiliate_url,
        source_platform: form.source_platform,
      }),
    });
    if (res.ok) {
      setShowModal(false);
      await loadData();
    }
  }

  const confirmedRevenueCents = sales
    .filter((s) => s.is_confirmed)
    .reduce((acc, s) => acc + s.commission_cents, 0);
  const estimatedRevenueCents = sales
    .filter((s) => !s.is_confirmed)
    .reduce((acc, s) => acc + s.commission_cents, 0);

  return (
    <AppShell
      title="Afiliados & Receita"
      subtitle="Produtos afiliados isolados por conta, com separação clara entre receitas confirmadas e estimativas."
      actions={
        <Button onClick={() => setShowModal(true)}>
          <Plus className="h-4 w-4" /> Novo Produto Afiliado
        </Button>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent>
            <p className="text-xs text-zinc-400">Cliques Registrados</p>
            <p className="mt-1 text-2xl font-semibold">{clicksCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-zinc-400">Comissão Confirmada</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-400">
              {formatBRL(confirmedRevenueCents)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-zinc-400">Comissão Estimada (Pendente)</p>
            <p className="mt-1 text-2xl font-semibold text-amber-300">
              {formatBRL(estimatedRevenueCents)}
            </p>
          </CardContent>
        </Card>
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Nenhum produto afiliado cadastrado"
          description="Cadastre produtos afiliados vinculados à conta desejada (ex: Achadinhos e Tecnologia)."
          action={
            <Button onClick={() => setShowModal(true)}>
              <Plus className="h-4 w-4" /> Cadastrar Produto
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.map((p) => (
            <Card key={p.id}>
              <CardHeader className="flex flex-row items-start justify-between">
                <div>
                  <h3 className="text-sm font-semibold">{p.name}</h3>
                  <p className="text-xs text-zinc-400">
                    {p.channels?.name ?? p.channel_id} • {p.affiliate_program}
                  </p>
                </div>
                <Badge tone="success">{p.commission_rate}%</Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-zinc-400">
                <p>Preço: {formatBRL(p.price_cents)}</p>
                <a
                  href={p.affiliate_url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate text-indigo-400 hover:underline"
                >
                  {p.affiliate_url}
                </a>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <Card className="w-full max-w-md">
            <CardHeader>
              <h2 className="text-sm font-semibold">Novo Produto Afiliado</h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-3">
                <div>
                  <label className="text-xs text-zinc-400">Conta</label>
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
                  <label className="text-xs text-zinc-400">Nome do Produto *</label>
                  <Input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-zinc-400">Preço (R$)</label>
                    <Input
                      type="number"
                      step="0.01"
                      value={form.price_brl}
                      onChange={(e) =>
                        setForm({ ...form, price_brl: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">Comissão (%)</label>
                    <Input
                      type="number"
                      step="0.1"
                      value={form.commission_rate}
                      onChange={(e) =>
                        setForm({ ...form, commission_rate: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Programa</label>
                  <Input
                    value={form.affiliate_program}
                    onChange={(e) =>
                      setForm({ ...form, affiliate_program: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Link de Afiliado *</label>
                  <Input
                    required
                    type="url"
                    placeholder="https://..."
                    value={form.affiliate_url}
                    onChange={(e) =>
                      setForm({ ...form, affiliate_url: e.target.value })
                    }
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setShowModal(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Salvar Produto</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
