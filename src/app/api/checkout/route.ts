import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";

const checkoutSchema = z.object({
  name: z.string().min(2, "Informe seu nome completo"),
  email: z.string().email("E-mail inválido"),
  whatsapp: z.string().min(8, "WhatsApp inválido"),
  paymentMethod: z.enum(["pix", "card"]),
  includeOrderBump: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Verifique os campos obrigatórios.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const basePriceCents = 3700;
    const bumpPriceCents = parsed.data.includeOrderBump ? 1490 : 0;
    const totalCents = basePriceCents + bumpPriceCents;
    const orderId = `ORD-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    // If a real payment gateway URL (Kiwify/Cakto/Stripe) is configured, return it for redirect
    const externalCheckoutUrl = process.env.NEXT_PUBLIC_CHECKOUT_URL?.trim();

    return NextResponse.json({
      ok: true,
      orderId,
      totalCents,
      paymentMethod: parsed.data.paymentMethod,
      includeOrderBump: parsed.data.includeOrderBump,
      externalCheckoutUrl: externalCheckoutUrl || null,
      pixCopyPaste:
        parsed.data.paymentMethod === "pix"
          ? `00020126580014BR.GOV.BCB.PIX0136TESTE-PIX-${orderId}5204000053039865405${(totalCents / 100).toFixed(2)}5802BR5925METODO MARMITA PRATICA6009SAO PAULO62070503***6304ABCD`
          : null,
      redirectUrl: `/obrigado?order=${orderId}&email=${encodeURIComponent(
        parsed.data.email
      )}${parsed.data.includeOrderBump ? "&bump=1" : ""}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao processar pedido" },
      { status: 500 }
    );
  }
}
