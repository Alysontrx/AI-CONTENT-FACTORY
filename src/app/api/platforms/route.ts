import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPlatformCapabilities } from "@/lib/services/platforms";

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

    let query = supabase
      .from("channel_platform_accounts")
      .select("id, channel_id, platform, account_handle, external_account_id, status, scopes, permissions, last_verified_at, created_at, updated_at");

    if (channelId) {
      query = query.eq("channel_id", channelId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      accounts: data ?? [],
      capabilities: getPlatformCapabilities(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const platformAccountId = searchParams.get("id");
    if (!platformAccountId) {
      return NextResponse.json({ error: "id é obrigatório." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("channel_platform_accounts")
      .update({
        status: "disconnected",
        account_handle: null,
        external_account_id: null,
        scopes: [],
        last_verified_at: null,
      })
      .eq("id", platformAccountId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ account: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
