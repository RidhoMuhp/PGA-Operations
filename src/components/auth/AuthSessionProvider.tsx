"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { authRoleMeta, isAuthRole, type AuthRole } from "@/lib/authRoles";

type SessionSnapshot = {
  loading: boolean;
  authEnforced: boolean;
  configStatus: string | null;
  authenticated: boolean;
  devManualToolsEnabled: boolean;
  role: AuthRole | null;
  label: string | null;
  shortLabel: string | null;
};

export interface AuthSessionState extends SessionSnapshot {
  refreshSession: () => Promise<AuthRole | null>;
}

const unauthenticatedSnapshot: SessionSnapshot = {
  loading: false,
  authEnforced: true,
  configStatus: null,
  authenticated: false,
  devManualToolsEnabled: false,
  role: null,
  label: null,
  shortLabel: null,
};

const defaultSessionState: AuthSessionState = {
  loading: true,
  authEnforced: true,
  configStatus: null,
  authenticated: false,
  devManualToolsEnabled: false,
  role: null,
  label: null,
  shortLabel: null,
  refreshSession: async () => null,
};

const AuthSessionContext = createContext<AuthSessionState>(defaultSessionState);

async function fetchAuthSessionSnapshot(): Promise<SessionSnapshot> {
  try {
    const response = await fetch("/api/auth/session", {
      cache: "no-store",
    });
    if (!response.ok) return unauthenticatedSnapshot;

    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null) {
      return unauthenticatedSnapshot;
    }

    const record = data as Record<string, unknown>;
    const role = isAuthRole(record.role) ? record.role : null;
    const authenticated = Boolean(record.authenticated && role);
    const meta = role ? authRoleMeta[role] : null;

    return {
      loading: false,
      authEnforced: Boolean(record.authEnforced),
      configStatus:
        typeof record.configStatus === "string" ? record.configStatus : null,
      authenticated,
      devManualToolsEnabled: Boolean(record.devManualToolsEnabled),
      role: authenticated ? role : null,
      label: authenticated && meta ? meta.label : null,
      shortLabel: authenticated && meta ? meta.shortLabel : null,
    };
  } catch {
    return unauthenticatedSnapshot;
  }
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState<SessionSnapshot>({
    loading: true,
    authEnforced: true,
    configStatus: null,
    authenticated: false,
    devManualToolsEnabled: false,
    role: null,
    label: null,
    shortLabel: null,
  });

  const refreshSession = useCallback(async (): Promise<AuthRole | null> => {
    const snapshot = await fetchAuthSessionSnapshot();
    setState(snapshot);
    return snapshot.role;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchAuthSessionSnapshot().then((snapshot) => {
      if (!cancelled) {
        setState(snapshot);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <AuthSessionContext.Provider
      value={{
        ...state,
        refreshSession,
      }}
    >
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession(): AuthSessionState {
  return useContext(AuthSessionContext);
}
