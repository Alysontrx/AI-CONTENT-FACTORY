"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, Lock, QrCode, ShieldCheck } from "lucide-react";
import { Button, Card, CardContent, Input } from "@/components/ui/primitives";

export default function CheckoutPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "card">("pix");
  const [includeOrderBump, setIncludeOrderBump] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pixData, setPixData] = useState<{
    orderId: string;
    pixCopyPaste: string;
    redirectUrl: string;
  } | null>(null);

  const totalBRL = includeOrderBump ? "R$ 51,90" : "R$ 37,00";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          whatsapp,
          paymentMethod,
          includeOrderBump,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao finalizar pedido.");

      if (data.externalCheckoutUrl) {
        window.location.href = data.externalCheckoutUrl;
        return;
      }

      if (paymentMethod === "pix" && data.pixCopyPaste) {
        setPixData({
          orderId: data.orderId,
          pixCopyPaste: data.pixCopyPaste,
          redirectUrl: data.redirectUrl,
        });
      } else {
        router.push(data.redirectUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao processar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-50 py-8 px-4">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-lg font-bold">Checkout Seguro</h1>
            <p className="text-xs text-zinc-400">
              Método Marmita Prática • Acesso imediato por e-mail
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
            <Lock className="h-3.5 w-3.5" /> Ambiente Criptografado
          </span>
        </div>

        {pixData ? (
          <Card>
            <CardContent className="p-6 text-center space-y-4">
              <QrCode className="h-12 w-12 text-emerald-400 mx-auto" />
              <h2 className="text-lg font-bold">
                Pedido {pixData.orderId} gerado!
              </h2>
              <p className="text-xs text-zinc-400">
                Modo de demonstração local: copie o código PIX abaixo ou clique em
                simular pagamento confirmado para acessar a entrega do e-book.
              </p>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-[11px] font-mono break-all text-zinc-300">
                {pixData.pixCopyPaste}
              </div>
              <Button
                className="w-full bg-emerald-600 hover:bg-emerald-500"
                onClick={() => router.push(pixData.redirectUrl)}
              >
                <CheckCircle2 className="h-4 w-4" /> Confirmar Pagamento e Acessar E-book
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <form onSubmit={handleSubmit} className="lg:col-span-3 space-y-5">
              <Card>
                <CardContent className="p-5 space-y-3">
                  <h2 className="text-sm font-semibold">1. Seus dados para entrega</h2>
                  <div>
                    <label className="text-xs text-zinc-400">Nome completo *</label>
                    <Input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Maria Silva"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">E-mail (onde receberá o PDF) *</label>
                    <Input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="maria@email.com"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400">WhatsApp *</label>
                    <Input
                      required
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="(11) 99999-9999"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5 space-y-3">
                  <h2 className="text-sm font-semibold">2. Forma de pagamento</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("pix")}
                      className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-sm font-medium cursor-pointer ${
                        paymentMethod === "pix"
                          ? "border-emerald-500 bg-emerald-500/10 text-emerald-300"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      <QrCode className="h-4 w-4" /> PIX (Imediato)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("card")}
                      className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-sm font-medium cursor-pointer ${
                        paymentMethod === "card"
                          ? "border-emerald-500 bg-emerald-500/10 text-emerald-300"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      <CreditCard className="h-4 w-4" /> Cartão de Crédito
                    </button>
                  </div>

                  {/* Order Bump */}
                  <label className="mt-3 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeOrderBump}
                      onChange={(e) => setIncludeOrderBump(e.target.checked)}
                      className="mt-1"
                    />
                    <div className="text-xs">
                      <p className="font-bold text-amber-300">
                        SIM! Adicionar Guia de 15 Sobremesas Zero Açúcar (+ R$ 14,90)
                      </p>
                      <p className="text-zinc-300 mt-0.5">
                        Receitas doces prontas em 5 minutos para matar a vontade de doce sem
                        estragar a dieta.
                      </p>
                    </div>
                  </label>

                  {error && (
                    <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">
                      {error}
                    </p>
                  )}

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm"
                  >
                    {loading ? "Processando..." : `FINALIZAR COMPRA (${totalBRL})`}
                  </Button>
                </CardContent>
              </Card>
            </form>

            {/* Summary */}
            <div className="lg:col-span-2 space-y-4">
              <Card>
                <CardContent className="p-5 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold">Resumo do Pedido</h3>
                  <div className="flex justify-between text-zinc-300">
                    <span>Método Marmita Prática (E-book + Lista)</span>
                    <span>R$ 37,00</span>
                  </div>
                  {includeOrderBump && (
                    <div className="flex justify-between text-amber-300">
                      <span>Guia 15 Sobremesas Zero Açúcar</span>
                      <span>R$ 14,90</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-zinc-800 pt-3 text-base font-bold text-emerald-400">
                    <span>Total</span>
                    <span>{totalBRL}</span>
                  </div>
                  <div className="flex items-center gap-2 pt-2 text-[11px] text-zinc-400">
                    <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>Garantia incondicional de 7 dias + acesso imediato.</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
