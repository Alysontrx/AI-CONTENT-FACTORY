import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPlatformCapabilities } from "@/lib/services/platforms";

const createSocialProfileSchema = z.object({
  channel_id: z.string().uuid(),
  platform: z.enum(["tiktok", "instagram", "youtube"]),
  profile_name: z.string().min(2).max(120),
  publishing_settings: z.record(z.string(), z.unknown()).optional(),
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

    let query = supabase
      .from("channel_platform_accounts")
      .select(
        "id, channel_id, platform, profile_name, account_handle, external_account_id, status, is_active, scopes, permissions, publishing_settings, last_verified_at, created_at, updated_at, channels(id, name, niche)"
      )
      .order("created_at", { ascending: true });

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
    const parsed = createSocialProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados inválidos", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("channel_platform_accounts")
      .insert({
        channel_id: parsed.data.channel_id,
        platform: parsed.data.platform,
        profile_name: parsed.data.profile_name,
        publishing_settings: parsed.data.publishing_settings ?? {},
        status: "disconnected",
        is_active: true,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ account: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await request.json();
    const { id, profile_name, publishing_settings, is_active } = body;
    if (!id) {
      return NextResponse.json({ error: "id é obrigatório." }, { status: 400 });
    }

    const patch: Record<string, unknown> = {};
    if (typeof profile_name === "string") patch.profile_name = profile_name;
    if (publishing_settings && typeof publishing_settings === "object") {
      patch.publishing_settings = publishing_settings;
    }
    if (typeof is_active === "boolean") patch.is_active = is_active;

    const { data, error } = await supabase
      .from("channel_platform_accounts")
      .update(patch)
      .eq("id", id)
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
