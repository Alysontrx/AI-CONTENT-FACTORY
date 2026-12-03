import { CheckCircle2, Clock, ShieldCheck, Sparkles, Utensils } from "lucide-react";
import { OfertaCta } from "@/components/oferta-cta";

export default function OfertaPage() {
  const baseCheckout =
    process.env.NEXT_PUBLIC_CHECKOUT_URL?.trim() || "/checkout";
  const benefits = [
    "Receitas fit prontas em até 15 minutos usando ingredientes simples do mercado",
    "Guia de preparo semanal: cozinhe para 5 dias em apenas 1h30 no domingo",
    "Lista de compras semanal pronta por categoria (proteínas, carboidratos, vegetais)",
    "Tabela de macros e calorias estimadas por porção para não sair da dieta",
  ];

  const bonuses = [
    {
      title: "Bônus 1 — Guia de Temperos & Molhos Fit",
      desc: "7 combinações para nunca enjoar de frango e carne moída durante a semana.",
      value: "R$ 29,00",
    },
    {
      title: "Bônus 2 — Checklist de Congelamento Seguro",
      desc: "Como armazenar sem perder textura, sabor e validade na geladeira ou freezer.",
      value: "R$ 19,00",
    },
  ];

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-50">
      {/* Top urgency bar */}
      <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
        OFERTA DE LANÇAMENTO • ACESSO IMEDIATO NO SEU E-MAIL • GARANTIA DE 7 DIAS
      </div>

      <main className="mx-auto max-w-3xl px-4 py-12 space-y-12">
        {/* Hero */}
        <section className="text-center space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Utensils className="h-3.5 w-3.5" /> Método Marmita Prática
          </span>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
            Pare de gastar com delivery: faça{" "}
            <span className="text-emerald-400">marmitas fit da semana toda</span> em 1h30
          </h1>
          <p className="mx-auto max-w-xl text-base text-zinc-400">
            Receitas rápidas de 15 minutos, lista de compras pronta e plano passo a passo
            para você economizar tempo, dinheiro e manter a dieta sem sofrimento.
          </p>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-4 text-sm text-zinc-300">
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-emerald-400" /> Acesso Vitalício
              </span>
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-emerald-400" /> Formato PDF Celular & Impressão
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> 7 Dias de Garantia
              </span>
            </div>

            <div className="pt-2">
              <p className="text-xs text-zinc-500 line-through">De R$ 97,00 por apenas</p>
              <p className="text-4xl font-extrabold text-emerald-400">
                R$ 37,00 <span className="text-sm font-normal text-zinc-400">à vista ou no PIX</span>
              </p>
            </div>

            <OfertaCta
              baseHref={baseCheckout}
              label="QUERO GARANTIR O MEU AGORA →"
              className="block w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 py-4 text-center text-base font-bold text-zinc-950 transition-colors shadow-lg shadow-emerald-500/20"
            />
          </div>
        </section>

        {/* Benefits */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-center">O que você vai receber hoje</h2>
          <div className="grid gap-3">
            {benefits.map((b) => (
              <div
                key={b}
                className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4"
              >
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <p className="text-sm text-zinc-200">{b}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Bonuses */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-center">Bônus exclusivos inclusos</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {bonuses.map((bonus) => (
              <div
                key={bonus.title}
                className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-5 space-y-2"
              >
                <span className="text-[11px] font-semibold uppercase text-emerald-400">
                  Grátis (Valor: {bonus.value})
                </span>
                <h3 className="text-sm font-bold">{bonus.title}</h3>
                <p className="text-xs text-zinc-400">{bonus.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-8 text-center space-y-4">
          <ShieldCheck className="h-10 w-10 text-emerald-400 mx-auto" />
          <h2 className="text-xl font-bold">Garantia Incondicional de 7 Dias</h2>
          <p className="text-sm text-zinc-400 max-w-lg mx-auto">
            Teste as receitas e a lista de compras por 7 dias. Se não economizar tempo e
            dinheiro na sua rotina, devolvemos 100% do valor sem perguntas.
          </p>
          <OfertaCta
            baseHref={baseCheckout}
            label="COMPRAR POR R$ 37,00 →"
            className="inline-block rounded-xl bg-emerald-500 hover:bg-emerald-400 px-8 py-4 text-base font-bold text-zinc-950 transition-colors"
          />
        </section>
      </main>
    </div>
  );
}
