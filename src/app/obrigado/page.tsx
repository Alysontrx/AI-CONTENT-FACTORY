"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Download } from "lucide-react";

function ObrigadoContent() {
  const params = useSearchParams();
  const order = params.get("order") || "TESTE";
  const email = params.get("email");

  return (
    <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center space-y-5">
      <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto" />
      <h1 className="text-2xl font-bold">Compra Confirmada!</h1>
      <p className="text-sm text-zinc-400">
        Pedido <strong className="text-zinc-200">{order}</strong>{" "}
        {email ? `enviado para ${email}.` : "confirmado."}
      </p>

      <div className="space-y-3 pt-2">
        <a
          href="/api/ebook"
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 py-3.5 text-sm font-bold text-zinc-950 transition-colors"
        >
          <Download className="h-4 w-4" /> Abrir / Baixar E-book Completo (PDF/HTML)
        </a>

        <Link
          href="/oferta"
          className="block text-xs text-zinc-400 hover:text-zinc-200 underline"
        >
          Voltar para a página de oferta
        </Link>
      </div>
    </div>
  );
}

export default function ObrigadoPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-50 p-4">
      <Suspense
        fallback={
          <div className="text-sm text-zinc-400">Carregando pedido...</div>
        }
      >
        <ObrigadoContent />
      </Suspense>
    </div>
  );
}
