import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { scheduleApprovedPublication } from "@/lib/services/publications";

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
      .from("publications")
      .select("*, channels(id, name, niche), videos(id, title, current_version), publication_platforms(*)")
      .order("scheduled_for", { ascending: true });

    if (channelId) {
      query = query.eq("channel_id", channelId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ publications: data ?? [] });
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
    const { channelId, videoId, videoVersionId, platforms, scheduledFor } = body;

    if (!channelId || !videoId || !videoVersionId || !Array.isArray(platforms) || !scheduledFor) {
      return NextResponse.json(
        { error: "channelId, videoId, videoVersionId, platforms e scheduledFor são obrigatórios." },
        { status: 400 }
      );
    }

    const publication = await scheduleApprovedPublication(supabase, {
      channelId,
      videoId,
      videoVersionId,
      platforms,
      scheduledFor,
    });

    return NextResponse.json({ publication }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Publicação bloqueada" },
      { status: 403 }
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
    const { publicationId, action, scheduledFor } = body;
    if (!publicationId) {
      return NextResponse.json({ error: "publicationId é obrigatório." }, { status: 400 });
    }

    if (action === "cancel") {
      const { data, error } = await supabase
        .from("publications")
        .update({ status: "cancelled" })
        .eq("id", publicationId)
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await supabase
        .from("publication_platforms")
        .update({ status: "cancelled" })
        .eq("publication_id", publicationId);
      return NextResponse.json({ publication: data });
    }

    if (scheduledFor) {
      const { data, error } = await supabase
        .from("publications")
        .update({ scheduled_for: scheduledFor, status: "scheduled" })
        .eq("id", publicationId)
        .select("*")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await supabase
        .from("publication_platforms")
        .update({ scheduled_for: scheduledFor, status: "scheduled" })
        .eq("publication_id", publicationId);
      return NextResponse.json({ publication: data });
    }

    return NextResponse.json({ error: "Nenhuma ação válida informada." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
