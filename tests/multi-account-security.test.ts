import { describe, it, expect, beforeEach } from "vitest";
import { encryptSecret, decryptSecret } from "@/lib/crypto/credentials";
import { createChannelSchema } from "@/lib/services/channels";
import { runAgentTask } from "@/lib/services/agents";
import { processApprovalDecision } from "@/lib/services/telegram";
import { createVideoWithInitialVersion } from "@/lib/services/production";
import { scheduleApprovedPublication } from "@/lib/services/publications";
import { getPlatformCapabilities } from "@/lib/services/platforms";

/**
 * Lightweight in-memory Supabase mock that enforces table filtering by eq()
 * to test business logic, isolation, idempotency, and approval guards.
 */
function createMockSupabase(initialData: Record<string, Array<Record<string, unknown>>>) {
  const db: Record<string, Array<Record<string, unknown>>> = structuredClone(initialData);

  function makeBuilder(table: string) {
    let filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let pendingInsert: Array<Record<string, unknown>> | null = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    let isUpsert = false;
    let upsertConflictKey: string | null = null;
    let limitCount: number | null = null;

    const builder = {
      select() {
        return builder;
      },
      insert(rows: Record<string, unknown> | Array<Record<string, unknown>>) {
        pendingInsert = Array.isArray(rows) ? rows : [rows];
        return builder;
      },
      upsert(
        rows: Record<string, unknown> | Array<Record<string, unknown>>,
        opts?: { onConflict?: string }
      ) {
        pendingInsert = Array.isArray(rows) ? rows : [rows];
        isUpsert = true;
        upsertConflictKey = opts?.onConflict ?? null;
        return builder;
      },
      update(patch: Record<string, unknown>) {
        pendingUpdate = patch;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      gte() {
        return builder;
      },
      order() {
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      async single() {
        const res = await builder.execute();
        if (!res.data || (Array.isArray(res.data) && res.data.length === 0)) {
          return { data: null, error: { message: "Not found" } };
        }
        return {
          data: Array.isArray(res.data) ? res.data[0] : res.data,
          error: null,
        };
      },
      async maybeSingle() {
        const res = await builder.execute();
        return {
          data: Array.isArray(res.data) ? res.data[0] ?? null : res.data,
          error: null,
        };
      },
      then(resolve: (value: { data: unknown; error: null }) => void) {
        builder.execute().then(resolve);
      },
      async execute() {
        db[table] = db[table] ?? [];

        if (pendingInsert) {
          const inserted: Array<Record<string, unknown>> = [];
          for (const item of pendingInsert) {
            const row: Record<string, unknown> = {
              id: item.id ?? crypto.randomUUID(),
              created_at: new Date().toISOString(),
              ...item,
            };
            if (isUpsert && upsertConflictKey) {
              const keys = upsertConflictKey.split(",").map((k) => k.trim());
              const existingIdx = db[table].findIndex((r) =>
                keys.every((k) => r[k] === row[k])
              );
              if (existingIdx >= 0) {
                db[table][existingIdx] = { ...db[table][existingIdx], ...row };
                inserted.push(db[table][existingIdx]);
                continue;
              }
            }
            db[table].push(row);
            inserted.push(row);
          }
          return { data: inserted, error: null };
        }

        if (pendingUpdate) {
          const updated: Array<Record<string, unknown>> = [];
          db[table] = db[table].map((row) => {
            if (filters.every((f) => f(row))) {
              const next = { ...row, ...pendingUpdate };
              updated.push(next);
              return next;
            }
            return row;
          });
          return { data: updated, error: null };
        }

        let rows = db[table].filter((r) => filters.every((f) => f(r)));
        if (limitCount !== null) {
          rows = rows.slice(0, limitCount);
        }
        return { data: rows, error: null };
      },
    };

    return builder;
  }

  return {
    db,
    from: (table: string) => makeBuilder(table),
  };
}

describe("AI Content Factory — Multi-Account & Security Suite", () => {
  beforeEach(() => {
    process.env.CREDENTIALS_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
  });

  it("encrypts and decrypts OAuth credentials with AES-256-GCM", () => {
    const token = "ya29.a0AfH6SMBxSecretToken123";
    const encrypted = encryptSecret(token);
    expect(encrypted.ciphertext).not.toContain(token);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it("supports creating 5 initial accounts plus 6th+ account with no fixed limit", () => {
    const accounts = [
      "Mistérios e Curiosidades",
      "Achadinhos e Tecnologia",
      "Inteligência Artificial",
      "Conta Disponível 4",
      "Conta Disponível 5",
      "Conta Expansão 6",
    ];
    for (const name of accounts) {
      const parsed = createChannelSchema.safeParse({ name, status: "active" });
      expect(parsed.success).toBe(true);
    }
  });

  it("prevents cross-channel agent execution and marks integration_pending when AI key is absent", async () => {
    const mock = createMockSupabase({
      channels: [
        { id: "ch-1", name: "Mistérios e Curiosidades", niche: "Mistérios" },
        { id: "ch-2", name: "Achadinhos e Tecnologia", niche: "Tecnologia" },
      ],
      ai_agents: [
        {
          id: "ag-1",
          channel_id: "ch-1",
          name: "Pesquisador Mistérios",
          role: "researcher",
          model: "gpt-4o-mini",
          is_active: true,
          system_prompt: "Apenas mistérios.",
        },
      ],
      agent_tasks: [],
      agent_executions: [],
    });

    // Attempt to run ch-1 agent under ch-2 context must fail
    await expect(
      runAgentTask(mock as never, {
        channelId: "ch-2",
        agentId: "ag-1",
        taskType: "research",
        promptInput: "Buscar pauta",
      })
    ).rejects.toThrow("Agente não encontrado para esta conta.");

    // Running under ch-1 without OPENAI_API_KEY must report integration_pending (never simulated)
    const result = await runAgentTask(mock as never, {
      channelId: "ch-1",
      agentId: "ag-1",
      taskType: "research",
      promptInput: "Buscar pauta",
    });
    expect(result.status).toBe("integration_pending");
  });

  it("blocks unauthorized Telegram users and logs unauthorized_attempt", async () => {
    const mock = createMockSupabase({
      telegram_users: [
        {
          id: "tu-1",
          telegram_user_id: 999,
          is_authorized: true,
          allowed_channel_ids: ["ch-1"],
        },
      ],
      video_approvals: [
        {
          id: "appr-1",
          channel_id: "ch-1",
          video_id: "vid-1",
          video_version_id: "ver-1",
          version_number: 1,
          requested_platforms: ["instagram", "tiktok"],
          status: "pending",
        },
      ],
      approval_events: [],
    });

    const res = await processApprovalDecision(mock as never, {
      approvalId: "appr-1",
      decision: "approve",
      telegramUserId: 111111, // Unauthorized
    });

    expect(res.ok).toBe(false);
    expect(res.code).toBe("UNAUTHORIZED_TELEGRAM_USER");
    expect(mock.db.approval_events.length).toBe(1);
    expect(mock.db.approval_events[0].event_type).toBe("unauthorized_attempt");
  });

  it("enforces idempotency on Telegram approval and prevents duplicate publications", async () => {
    const mock = createMockSupabase({
      telegram_users: [
        {
          id: "tu-1",
          telegram_user_id: 999,
          is_authorized: true,
          allowed_channel_ids: ["ch-1"],
        },
      ],
      videos: [
        { id: "vid-1", channel_id: "ch-1", current_version: 1, status: "pending_approval" },
      ],
      video_versions: [
        { id: "ver-1", video_id: "vid-1", version_number: 1, status: "pending_approval" },
      ],
      channel_platform_accounts: [
        { id: "acc-ig-1", channel_id: "ch-1", platform: "instagram" },
        { id: "acc-yt-1", channel_id: "ch-1", platform: "youtube" },
      ],
      video_platform_variants: [],
      video_approvals: [
        {
          id: "appr-1",
          channel_id: "ch-1",
          video_id: "vid-1",
          video_version_id: "ver-1",
          version_number: 1,
          requested_platforms: ["instagram", "youtube"],
          requested_platform_account_ids: ["acc-ig-1", "acc-yt-1"],
          approved_platform_account_ids: [],
          rejected_platform_account_ids: [],
          status: "pending",
        },
      ],
      approval_events: [],
      publications: [],
      publication_platforms: [],
    });

    const first = await processApprovalDecision(mock as never, {
      approvalId: "appr-1",
      decision: "approve",
      telegramUserId: 999,
    });
    expect(first.ok).toBe(true);
    expect(first.code).toBe("APPROVED");
    expect(mock.db.publications.length).toBe(1);
    expect(mock.db.publication_platforms.length).toBe(2);

    // Second click on same approval must be idempotent
    const second = await processApprovalDecision(mock as never, {
      approvalId: "appr-1",
      decision: "approve",
      telegramUserId: 999,
    });
    expect(second.ok).toBe(true);
    expect(second.code).toBe("ALREADY_APPROVED_IDEMPOTENT");
    expect(mock.db.publications.length).toBe(1);
  });

  it("creates v+1 and preserves previous version when changes are requested", async () => {
    const mock = createMockSupabase({
      telegram_users: [
        {
          id: "tu-1",
          telegram_user_id: 999,
          is_authorized: true,
          allowed_channel_ids: [],
        },
      ],
      videos: [
        {
          id: "vid-1",
          channel_id: "ch-1",
          current_version: 1,
          duration_seconds: 45,
          status: "pending_approval",
        },
      ],
      video_versions: [
        { id: "ver-1", video_id: "vid-1", version_number: 1, status: "pending_approval" },
      ],
      video_approvals: [
        {
          id: "appr-1",
          channel_id: "ch-1",
          video_id: "vid-1",
          video_version_id: "ver-1",
          version_number: 1,
          requested_platforms: ["tiktok"],
          status: "pending",
        },
      ],
      agent_tasks: [],
      approval_events: [],
    });

    const res = await processApprovalDecision(mock as never, {
      approvalId: "appr-1",
      decision: "changes",
      telegramUserId: 999,
      reason: "Ajustar legenda inicial",
    });

    expect(res.ok).toBe(true);
    expect(res.code).toBe("CHANGES_REQUESTED");
    expect(mock.db.videos[0].current_version).toBe(2);
    expect(mock.db.video_versions.length).toBe(2);
    expect(mock.db.video_versions[0].status).toBe("superseded");
    expect(mock.db.agent_tasks.length).toBe(1);
  });

  it("blocks publishing any video without explicit approval", async () => {
    const mock = createMockSupabase({
      video_approvals: [
        {
          id: "appr-pending",
          channel_id: "ch-1",
          video_id: "vid-1",
          video_version_id: "ver-1",
          status: "pending",
        },
      ],
    });

    await expect(
      scheduleApprovedPublication(mock as never, {
        channelId: "ch-1",
        videoId: "vid-1",
        videoVersionId: "ver-1",
        platforms: ["instagram"],
        scheduledFor: new Date().toISOString(),
      })
    ).rejects.toThrow("Publicação bloqueada");
  });

  it("reports honest OAuth status when platform keys are not configured", () => {
    const caps = getPlatformCapabilities();
    expect(caps).toHaveLength(3);
    expect(caps.every((c) => c.oauthConfigured === false)).toBe(true);
  });

  it("produces 1 base video per niche with adapted TikTok and Instagram variants", async () => {
    const channelUuid = "11111111-1111-4111-8111-111111111111";
    const mock = createMockSupabase({
      channel_settings: [{ channel_id: channelUuid, daily_production_limit: 5 }],
      videos: [],
      video_versions: [],
      video_platform_variants: [],
      channel_platform_accounts: [
        { id: "acc-tt-1", channel_id: channelUuid, platform: "tiktok", is_active: true, publishing_settings: {} },
        { id: "acc-ig-1", channel_id: channelUuid, platform: "instagram", is_active: true, publishing_settings: {} },
      ],
    });

    const result = await createVideoWithInitialVersion(mock as never, {
      channel_id: channelUuid,
      title: "O Mistério do Triângulo",
      description: "Descubra os fatos reais",
      caption: "Você sabia disso?",
      hashtags: ["#misterios", "#curiosidades"],
      duration_seconds: 48,
      target_platforms: ["tiktok", "instagram"],
    });

    expect(result.variants).toHaveLength(2);
    expect(result.variants.map((v) => v.platform)).toEqual(["tiktok", "instagram"]);
    expect(result.variants[0].video_version_id).toBe(result.version.id);
    expect(result.variants[1].video_version_id).toBe(result.version.id);
    expect(result.variants[0].cta).not.toBe(result.variants[1].cta);
  });

  it("supports individualized Telegram approval (approve TikTok only, reject Instagram) and blocks publishing to rejected profile", async () => {
    const mock = createMockSupabase({
      telegram_users: [
        { id: "tu-1", telegram_user_id: 999, is_authorized: true, allowed_channel_ids: ["ch-1"] },
      ],
      channel_platform_accounts: [
        { id: "acc-tt-1", channel_id: "ch-1", platform: "tiktok", profile_name: "TikTok Mistérios" },
        { id: "acc-ig-1", channel_id: "ch-1", platform: "instagram", profile_name: "Instagram Mistérios" },
      ],
      videos: [
        { id: "vid-1", channel_id: "ch-1", current_version: 1, status: "pending_approval" },
      ],
      video_versions: [
        { id: "ver-1", video_id: "vid-1", version_number: 1, status: "pending_approval" },
      ],
      video_platform_variants: [
        { id: "var-tt", video_version_id: "ver-1", platform_account_id: "acc-tt-1", platform: "tiktok" },
        { id: "var-ig", video_version_id: "ver-1", platform_account_id: "acc-ig-1", platform: "instagram" },
      ],
      video_approvals: [
        {
          id: "appr-1",
          channel_id: "ch-1",
          video_id: "vid-1",
          video_version_id: "ver-1",
          version_number: 1,
          requested_platforms: ["tiktok", "instagram"],
          requested_platform_account_ids: ["acc-tt-1", "acc-ig-1"],
          approved_platform_account_ids: [],
          rejected_platform_account_ids: [],
          platform_decisions: { "acc-tt-1": "pending", "acc-ig-1": "pending" },
          status: "pending",
        },
      ],
      approval_events: [],
      publications: [],
      publication_platforms: [],
    });

    // Approve TikTok only
    const approveTT = await processApprovalDecision(mock as never, {
      approvalId: "appr-1",
      decision: "approve_one",
      platformAccountId: "acc-tt-1",
      telegramUserId: 999,
    });
    expect(approveTT.ok).toBe(true);
    expect(approveTT.code).toBe("APPROVED_SINGLE_PLATFORM");
    expect(mock.db.publication_platforms).toHaveLength(1);
    expect(mock.db.publication_platforms[0].platform_account_id).toBe("acc-tt-1");

    // Reject Instagram
    const rejectIG = await processApprovalDecision(mock as never, {
      approvalId: "appr-1",
      decision: "reject_one",
      platformAccountId: "acc-ig-1",
      telegramUserId: 999,
      reason: "Ajustar capa do Reels",
    });
    expect(rejectIG.ok).toBe(true);
    expect(rejectIG.code).toBe("REJECTED_SINGLE_PLATFORM");
    expect(mock.db.publication_platforms).toHaveLength(1);

    // Scheduling publication for rejected Instagram profile MUST throw
    await expect(
      scheduleApprovedPublication(mock as never, {
        channelId: "ch-1",
        videoId: "vid-1",
        videoVersionId: "ver-1",
        platformAccountIds: ["acc-ig-1"],
        scheduledFor: new Date().toISOString(),
      })
    ).rejects.toThrow("rejeitado");
  });
});
