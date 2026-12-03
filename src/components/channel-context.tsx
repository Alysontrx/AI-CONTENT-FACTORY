"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Channel, ChannelPlatformAccount } from "@/lib/types/database";

interface ChannelContextValue {
  channels: Channel[];
  socialAccounts: ChannelPlatformAccount[];
  selectedChannelId: string; // "all" or channel UUID
  selectedSocialAccountId: string; // "all" or platform_account_id UUID
  selectedChannel: Channel | null;
  selectedSocialAccount: ChannelPlatformAccount | null;
  setSelectedChannelId: (id: string) => void;
  setSelectedSocialAccountId: (id: string) => void;
  loading: boolean;
  supabaseConfigured: boolean;
  refreshChannels: () => Promise<void>;
}

const ChannelContext = createContext<ChannelContextValue>({
  channels: [],
  socialAccounts: [],
  selectedChannelId: "all",
  selectedSocialAccountId: "all",
  selectedChannel: null,
  selectedSocialAccount: null,
  setSelectedChannelId: () => {},
  setSelectedSocialAccountId: () => {},
  loading: true,
  supabaseConfigured: true,
  refreshChannels: async () => {},
});

export function ChannelProvider({ children }: { children: React.ReactNode }) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<ChannelPlatformAccount[]>([]);
  const [selectedChannelId, setSelectedChannelIdState] = useState<string>("all");
  const [selectedSocialAccountId, setSelectedSocialAccountIdState] =
    useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);

  const setSelectedChannelId = useCallback((id: string) => {
    setSelectedChannelIdState(id);
    setSelectedSocialAccountIdState("all");
    if (typeof window !== "undefined") {
      localStorage.setItem("acf_selected_channel_id", id);
    }
  }, []);

  const setSelectedSocialAccountId = useCallback((id: string) => {
    setSelectedSocialAccountIdState(id);
  }, []);

  const refreshChannels = useCallback(async () => {
    setLoading(true);
    try {
      const [res, platRes] = await Promise.all([
        fetch("/api/channels"),
        fetch("/api/platforms"),
      ]);
      if (res.status === 503) {
        setSupabaseConfigured(false);
        setChannels([]);
        return;
      }
      if (!res.ok) {
        setChannels([]);
        return;
      }
      const data = await res.json();
      const list: Channel[] = data.channels ?? [];
      setSupabaseConfigured(true);

      if (platRes.ok) {
        const platData = await platRes.json();
        setSocialAccounts(platData.accounts ?? []);
      }

      // Auto-seed the 3 niches + 6 social profiles on first login if workspace is empty
      if (list.length === 0) {
        const seedRes = await fetch("/api/channels/seed", { method: "POST" });
        if (seedRes.ok) {
          const [retry, retryPlat] = await Promise.all([
            fetch("/api/channels"),
            fetch("/api/platforms"),
          ]);
          if (retry.ok) {
            const retryData = await retry.json();
            setChannels(retryData.channels ?? []);
          }
          if (retryPlat.ok) {
            const rpData = await retryPlat.json();
            setSocialAccounts(rpData.accounts ?? []);
          }
          return;
        }
      }

      setChannels(list);
    } catch {
      setChannels([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("acf_selected_channel_id");
      if (saved) setSelectedChannelIdState(saved);
    }
    refreshChannels();
  }, [refreshChannels]);

  const selectedChannel =
    selectedChannelId === "all"
      ? null
      : channels.find((c) => c.id === selectedChannelId) ?? null;

  const selectedSocialAccount =
    selectedSocialAccountId === "all"
      ? null
      : socialAccounts.find((s) => s.id === selectedSocialAccountId) ?? null;

  return (
    <ChannelContext.Provider
      value={{
        channels,
        socialAccounts,
        selectedChannelId,
        selectedSocialAccountId,
        selectedChannel,
        selectedSocialAccount,
        setSelectedChannelId,
        setSelectedSocialAccountId,
        loading,
        supabaseConfigured,
        refreshChannels,
      }}
    >
      {children}
    </ChannelContext.Provider>
  );
}

export function useChannelContext() {
  return useContext(ChannelContext);
}
