import type { PlatformType } from "@/lib/types/database";

export interface PlatformCapabilityInfo {
  platform: PlatformType;
  label: string;
  oauthConfigured: boolean;
  requiredEnvVars: string[];
  officialLimitations: string;
  supportedOperations: string[];
}

export function getPlatformCapabilities(): PlatformCapabilityInfo[] {
  return [
    {
      platform: "instagram",
      label: "Instagram Reels",
      oauthConfigured: Boolean(
        process.env.INSTAGRAM_CLIENT_ID?.trim() &&
          process.env.INSTAGRAM_CLIENT_SECRET?.trim()
      ),
      requiredEnvVars: ["INSTAGRAM_CLIENT_ID", "INSTAGRAM_CLIENT_SECRET"],
      officialLimitations:
        "Requer conta Instagram Business ou Creator vinculada a uma Página do Facebook e aprovação Meta App Review (instagram_content_publish).",
      supportedOperations: ["Publicar Reels via container URL", "Consultar insights básicos"],
    },
    {
      platform: "tiktok",
      label: "TikTok",
      oauthConfigured: Boolean(
        process.env.TIKTOK_CLIENT_KEY?.trim() &&
          process.env.TIKTOK_CLIENT_SECRET?.trim()
      ),
      requiredEnvVars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
      officialLimitations:
        "TikTok Content Posting API exige auditoria do app para publicação direta pública; apps não auditados postam apenas em rascunho/privado.",
      supportedOperations: ["Upload de vídeo (Inbox/Direct Post)", "Leitura de perfil"],
    },
    {
      platform: "youtube",
      label: "YouTube Shorts",
      oauthConfigured: Boolean(
        process.env.YOUTUBE_CLIENT_ID?.trim() &&
          process.env.YOUTUBE_CLIENT_SECRET?.trim()
      ),
      requiredEnvVars: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
      officialLimitations:
        "YouTube Data API v3 possui cota diária padrão de 10.000 unidades (1 upload = ~1.600 unidades) e requer verificação OAuth para vídeos públicos.",
      supportedOperations: ["Upload de Shorts (<=60s vertical)", "Agendamento via publishAt"],
    },
  ];
}
