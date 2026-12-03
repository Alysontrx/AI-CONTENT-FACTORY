/**
 * Video Generation Service
 * Supports OpenAI-compatible /v1/videos endpoints (e.g. veo-3.1 / veo-3.1-fast on sixtysix.online)
 * Reports 'integration_pending' if the configured key does not have video models enabled.
 */

export interface GenerateVideoClipParams {
  prompt: string;
  model?: "veo-3.1-fast" | "veo-3.1";
  aspectRatio?: "9:16" | "16:9";
}

export interface GenerateVideoClipResult {
  status: "completed" | "integration_pending" | "failed";
  videoId?: string;
  videoUrl?: string;
  message?: string;
}

export async function generateVideoClip(
  params: GenerateVideoClipParams
): Promise<GenerateVideoClipResult> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: "integration_pending",
      message: "OPENAI_API_KEY não configurada para geração de vídeo.",
    };
  }

  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");

  const res = await fetch(`${baseUrl}/videos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: params.model ?? "veo-3.1-fast",
      prompt: params.prompt,
      aspect_ratio: params.aspectRatio ?? "9:16",
    }),
  });

  if (res.status === 404) {
    const errText = await res.text();
    return {
      status: "integration_pending",
      message: `Modelo de vídeo não liberado nesta chave (${errText}).`,
    };
  }

  if (!res.ok) {
    const errText = await res.text();
    return {
      status: "failed",
      message: `Erro na API de vídeo (${res.status}): ${errText}`,
    };
  }

  const data = await res.json();
  return {
    status: "completed",
    videoId: data.id,
    videoUrl: data.url || data.data?.[0]?.url,
  };
}
