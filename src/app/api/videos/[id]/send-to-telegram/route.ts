import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSignedAssetUrl } from "@/lib/services/production";
import { sendVideoForTelegramApproval } from "@/lib/services/telegram";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: videoId } = await context.params;
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { data: video } = await supabase
      .from("videos")
      .select("*")
      .eq("id", videoId)
      .single();

    if (!video) {
      return NextResponse.json({ error: "Vídeo não encontrado." }, { status: 404 });
    }

    const { data: version } = await supabase
      .from("video_versions")
      .select("*")
      .eq("video_id", video.id)
      .eq("version_number", body.versionNumber ?? video.current_version)
      .single();

    if (!version) {
      return NextResponse.json(
        { error: "Versão do vídeo não encontrada." },
        { status: 404 }
      );
    }

    const signedUrl = version.storage_path
      ? await getSignedAssetUrl(supabase, version.storage_bucket, version.storage_path, 3600)
      : null;

    const result = await sendVideoForTelegramApproval(supabase, {
      channelId: video.channel_id,
      videoId: video.id,
      videoVersionId: version.id,
      signedVideoUrl: signedUrl,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
