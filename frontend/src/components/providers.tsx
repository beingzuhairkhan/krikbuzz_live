"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth.store";

export function Providers({ children }: { children: React.ReactNode }) {
  const setUser = useAuthStore((state) => state.setUser);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 3_000 },
          mutations: { retry: false },
        },
      }),
  );

  useEffect(() => {
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    let active = true;
    const restoreSession = async () => {
      try {
        await useAuthStore.persist.rehydrate();
        const token = useAuthStore.getState().token;
        if (!token) return;
        const user = await api.me(token);
        if (active && useAuthStore.getState().token === token) setUser(user);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore.getState().logout();
        } else if (error instanceof SyntaxError) {
          await useAuthStore.persist.clearStorage();
          useAuthStore.getState().logout();
        }
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, [setUser]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
