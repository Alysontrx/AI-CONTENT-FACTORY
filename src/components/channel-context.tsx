"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Channel } from "@/lib/types/database";

interface ChannelContextValue {
  channels: Channel[];
  selectedChannelId: string; // "all" or channel UUID
  selectedChannel: Channel | null;
  setSelectedChannelId: (id: string) => void;
  loading: boolean;
  supabaseConfigured: boolean;
  refreshChannels: () => Promise<void>;
}

const ChannelContext = createContext<ChannelContextValue>({
  channels: [],
  selectedChannelId: "all",
  selectedChannel: null,
  setSelectedChannelId: () => {},
  loading: true,
  supabaseConfigured: true,
  refreshChannels: async () => {},
});

export function ChannelProvider({ children }: { children: React.ReactNode }) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedChannelId, setSelectedChannelIdState] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);

  const setSelectedChannelId = useCallback((id: string) => {
    setSelectedChannelIdState(id);
    if (typeof window !== "undefined") {
      localStorage.setItem("acf_selected_channel_id", id);
    }
  }, []);

  const refreshChannels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/channels");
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

      // Auto-seed the 5 initial accounts on first login if workspace is empty
      if (list.length === 0) {
        const seedRes = await fetch("/api/channels/seed", { method: "POST" });
        if (seedRes.ok) {
          const retry = await fetch("/api/channels");
          if (retry.ok) {
            const retryData = await retry.json();
            setChannels(retryData.channels ?? []);
            return;
          }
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

  return (
    <ChannelContext.Provider
      value={{
        channels,
        selectedChannelId,
        selectedChannel,
        setSelectedChannelId,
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
