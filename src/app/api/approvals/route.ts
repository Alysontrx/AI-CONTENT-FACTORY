import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { processApprovalDecision } from "@/lib/services/telegram";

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
      .from("video_approvals")
      .select("*, channels(id, name, niche), videos(id, title, status, current_version)")
      .order("created_at", { ascending: false });

    if (channelId) {
      query = query.eq("channel_id", channelId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ approvals: data ?? [] });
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
    const { approvalId, decision, platformAccountId, reason } = body;

    if (
      !approvalId ||
      !["approve", "reject", "changes", "approve_one", "reject_one"].includes(
        decision
      )
    ) {
      return NextResponse.json(
        {
          error:
            "approvalId e decision (approve|reject|changes|approve_one|reject_one) são obrigatórios.",
        },
        { status: 400 }
      );
    }

    const result = await processApprovalDecision(supabase, {
      approvalId,
      decision,
      platformAccountId,
      profileId: user.id,
      reason,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 400 }
    );
  }
}
