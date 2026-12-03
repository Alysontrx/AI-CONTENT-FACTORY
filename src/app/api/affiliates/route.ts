import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const productSchema = z.object({
  channel_id: z.string().uuid(),
  name: z.string().min(2).max(160),
  description: z.string().max(1000).nullable().optional(),
  image_url: z.string().url().nullable().optional(),
  price_cents: z.number().int().min(0).default(0),
  currency: z.string().default("BRL"),
  commission_rate: z.number().min(0).default(0),
  commission_type: z.enum(["percentage", "fixed"]).default("percentage"),
  affiliate_program: z.string().max(120).default(""),
  affiliate_url: z.string().url(),
  source_platform: z.string().max(80).default(""),
  status: z.enum(["active", "paused", "archived"]).default("active"),
});

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const channelId = searchParams.get("channelId");

    let prodQuery = supabase
      .from("affiliate_products")
      .select("*, channels(id, name)")
      .order("created_at", { ascending: false });

    let salesQuery = supabase
      .from("affiliate_sales")
      .select("*")
      .order("occurred_at", { ascending: false });

    let clicksQuery = supabase
      .from("affiliate_clicks")
      .select("id, channel_id, product_id, clicked_at");

    if (channelId) {
      prodQuery = prodQuery.eq("channel_id", channelId);
      salesQuery = salesQuery.eq("channel_id", channelId);
      clicksQuery = clicksQuery.eq("channel_id", channelId);
    }

    const [prodRes, salesRes, clicksRes] = await Promise.all([
      prodQuery,
      salesQuery,
      clicksQuery,
    ]);

    return NextResponse.json({
      products: prodRes.data ?? [],
      sales: salesRes.data ?? [],
      clicksCount: clicksRes.data?.length ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await request.json();
    const parsed = productSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados inválidos", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("affiliate_products")
      .insert(parsed.data)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ product: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
