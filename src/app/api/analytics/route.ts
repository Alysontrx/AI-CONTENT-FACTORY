import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
    const platformAccountId = searchParams.get("platformAccountId");
    const days = Number(searchParams.get("days") || "30");
    const sinceDate = new Date(Date.now() - days * 86400_000)
      .toISOString()
      .slice(0, 10);

    let channelsQuery = supabase.from("channels").select("id, name, status, color_palette");
    let socialAccountsQuery = supabase
      .from("channel_platform_accounts")
      .select("id, channel_id, platform, profile_name, account_handle, status, is_active");
    let videosQuery = supabase.from("videos").select("id, channel_id, status");
    let pubsQuery = supabase.from("publications").select("id, channel_id, status");
    let dailyQuery = supabase
      .from("analytics_daily")
      .select("*")
      .gte("metric_date", sinceDate)
      .order("metric_date", { ascending: true });
    let earningsQuery = supabase.from("earnings").select("channel_id, amount_cents, is_confirmed");
    let expensesQuery = supabase.from("expenses").select("channel_id, amount_cents");
    let clicksQuery = supabase.from("affiliate_clicks").select("id, channel_id");
    let salesQuery = supabase
      .from("affiliate_sales")
      .select("channel_id, commission_cents, is_confirmed, status");

    if (channelId) {
      channelsQuery = channelsQuery.eq("id", channelId);
      socialAccountsQuery = socialAccountsQuery.eq("channel_id", channelId);
      videosQuery = videosQuery.eq("channel_id", channelId);
      pubsQuery = pubsQuery.eq("channel_id", channelId);
      dailyQuery = dailyQuery.eq("channel_id", channelId);
      earningsQuery = earningsQuery.eq("channel_id", channelId);
      expensesQuery = expensesQuery.eq("channel_id", channelId);
      clicksQuery = clicksQuery.eq("channel_id", channelId);
      salesQuery = salesQuery.eq("channel_id", channelId);
    }

    if (platformAccountId) {
      dailyQuery = dailyQuery.eq("platform_account_id", platformAccountId);
    }

    const [
      channelsRes,
      socialRes,
      videosRes,
      pubsRes,
      dailyRes,
      earningsRes,
      expensesRes,
      clicksRes,
      salesRes,
    ] = await Promise.all([
      channelsQuery,
      socialAccountsQuery,
      videosQuery,
      pubsQuery,
      dailyQuery,
      earningsQuery,
      expensesQuery,
      clicksQuery,
      salesQuery,
    ]);

    const channels = channelsRes.data ?? [];
    const socialAccounts = socialRes.data ?? [];
    const videos = videosRes.data ?? [];
    const pubs = pubsRes.data ?? [];
    const daily = dailyRes.data ?? [];
    const earnings = earningsRes.data ?? [];
    const expenses = expensesRes.data ?? [];
    const clicks = clicksRes.data ?? [];
    const sales = salesRes.data ?? [];

    const confirmedRevenueCents =
      earnings.filter((e) => e.is_confirmed).reduce((acc, e) => acc + e.amount_cents, 0) +
      sales.filter((s) => s.is_confirmed).reduce((acc, s) => acc + s.commission_cents, 0);

    const estimatedRevenueCents =
      earnings.filter((e) => !e.is_confirmed).reduce((acc, e) => acc + e.amount_cents, 0) +
      sales.filter((s) => !s.is_confirmed).reduce((acc, s) => acc + s.commission_cents, 0);

    const totalExpensesCents = expenses.reduce((acc, e) => acc + e.amount_cents, 0);
    const totalViews = daily.reduce((acc, d) => acc + Number(d.views || 0), 0);
    const totalFollowers = daily.reduce((acc, d) => Math.max(acc, Number(d.followers_total || 0)), 0);

    return NextResponse.json({
      summary: {
        totalAccounts: channels.length,
        activeAccounts: channels.filter((c) => c.status === "active").length,
        totalSocialProfiles: socialAccounts.length,
        connectedSocialProfiles: socialAccounts.filter(
          (s) => s.status === "connected"
        ).length,
        videosProduced: videos.length,
        videosPendingApproval: videos.filter((v) => v.status === "pending_approval").length,
        videosPublished: videos.filter((v) => v.status === "published").length,
        publicationsScheduled: pubs.filter((p) => p.status === "scheduled").length,
        totalViews,
        totalFollowers,
        affiliateClicks: clicks.length,
        confirmedSalesCount: sales.filter((s) => s.is_confirmed).length,
        confirmedRevenueCents,
        estimatedRevenueCents,
        expensesCents: totalExpensesCents,
        estimatedProfitCents: confirmedRevenueCents + estimatedRevenueCents - totalExpensesCents,
      },
      dailySeries: daily,
      channels,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro interno" },
      { status: 500 }
    );
  }
}
