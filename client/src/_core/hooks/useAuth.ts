import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo } from "react";
import { useClerk, useAuth as useClerkAuth } from "@clerk/clerk-react";

type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};

export function useAuth(options?: UseAuthOptions) {
  const { redirectOnUnauthenticated = false, redirectPath = getLoginUrl() } =
    options ?? {};
  const utils = trpc.useUtils();
  const { signOut } = useClerk();
  const clerkAuth = useClerkAuth();

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Only sync with Clerk when Clerk is actually the login method.
  // When using mock/cookie-based login, Clerk is not signed in — we must NOT
  // wipe the session in that case or the role will fall back to cached stale data.
  useEffect(() => {
    if (!clerkAuth.isLoaded) return;
    if (clerkAuth.isSignedIn) {
      // Clerk just signed in → fetch the latest DB user
      meQuery.refetch();
    } else {
      // Clerk is NOT signed in — only clear the session if the current session
      // was established via Clerk (loginMethod === 'clerk').
      // Leave cookie/mock sessions completely untouched.
      const currentUser = meQuery.data;
      if (currentUser && (currentUser as any).loginMethod === 'clerk') {
        utils.auth.me.setData(undefined, null);
      }
    }
  }, [clerkAuth.isLoaded, clerkAuth.isSignedIn]);

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.me.setData(undefined, null);
    },
  });

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch (error: unknown) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "UNAUTHORIZED"
      ) {
        // Skip throw for unauthorized session
      } else {
        // Log but don't re-throw — we always want to complete the logout flow
        console.warn("[logout] Backend logout error (ignored):", error);
      }
    } finally {
      utils.auth.me.setData(undefined, null);
      await utils.auth.me.invalidate();
      try {
        await signOut();
      } catch (err) {
        // Clerk may throw if no publishable key is configured (mock-login mode)
        console.warn("[logout] Clerk signOut failed (ignored):", err);
      }
    }
  }, [logoutMutation, utils, signOut]);

  const state = useMemo(() => {
    if (meQuery.data !== undefined && meQuery.data !== null) {
      localStorage.setItem(
        "manus-runtime-user-info",
        JSON.stringify({ user: meQuery.data })
      );
    }
    return {
      user: meQuery.data ?? null,
      loading: meQuery.isLoading || logoutMutation.isPending,
      error: meQuery.error ?? logoutMutation.error ?? null,
      isAuthenticated: Boolean(meQuery.data),
    };
  }, [
    meQuery.data,
    meQuery.error,
    meQuery.isLoading,
    logoutMutation.error,
    logoutMutation.isPending,
  ]);

  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (meQuery.isLoading || logoutMutation.isPending) return;
    if (state.user) return;
    if (typeof window === "undefined") return;
    if (window.location.pathname === redirectPath) return;

    window.location.href = redirectPath
  }, [
    redirectOnUnauthenticated,
    redirectPath,
    logoutMutation.isPending,
    meQuery.isLoading,
    state.user,
  ]);

  return {
    ...state,
    refresh: () => meQuery.refetch(),
    logout,
  };
}
