import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  bootstrapSession,
  deleteAccount as deleteAccountRequest,
  login as loginRequest,
  logout as logoutRequest,
  register as registerRequest,
  saveAccountResult,
  SESSION_EXPIRED_EVENT,
  ApiError,
  type AccountUser,
  type SessionSnapshot,
} from "../../api/client";
import {
  flushAccountResults,
  SERVER_REACHED_EVENT,
} from "../../api/pendingResults";
import { isRecord, readJson, writeJson } from "../typing/storage";
import { AuthContext, type AuthContextValue } from "./auth-context";

const ACCOUNT_KEY = "typethock.account.v1";
/** The free server can need a few minutes to wake after a quiet spell. */
const RETRY_MS = 20_000;
const MAX_RETRIES = 15;

/** Who was signed in here last, so a sleeping server does not sign them out. */
function rememberedUser(): AccountUser | null {
  const stored = readJson(ACCOUNT_KEY);
  return isRecord(stored) &&
    typeof stored.id === "string" &&
    typeof stored.username === "string" &&
    typeof stored.createdAt === "string"
    ? {
        id: stored.id,
        username: stored.username,
        createdAt: stored.createdAt,
      }
    : null;
}

function rememberUser(user: AccountUser | null): void {
  if (user !== null) {
    writeJson(ACCOUNT_KEY, user);
    return;
  }
  try {
    localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    // Without storage there was nothing to forget.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // The account service can take minutes to wake. Only someone who was signed
  // in here has a reason to wait for it; everyone else is a guest right away.
  const [status, setStatus] = useState<AuthContextValue["status"]>(() =>
    rememberedUser() === null ? "guest" : "loading",
  );
  const [user, setUser] = useState<AccountUser | null>(rememberedUser);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const activeUserId = useRef<string | null>(user?.id ?? null);

  const flushFor = useCallback((nextUser: AccountUser) => {
    setSyncNotice(null);
    void flushAccountResults(
      nextUser.id,
      async (result) => {
        if (activeUserId.current !== nextUser.id) {
          throw new Error("The active account changed before queue flush.");
        }
        return saveAccountResult(result);
      },
    ).then(({ discarded }) => {
      if (activeUserId.current === nextUser.id && discarded > 0) {
        setSyncNotice(
          discarded === 1
            ? "One queued result could not be synced and was removed."
            : `${String(discarded)} queued results could not be synced and were removed.`,
        );
      }
    });
  }, []);

  const applySession = useCallback(
    (snapshot: SessionSnapshot) => {
      const nextUser = snapshot.authenticated ? (snapshot.user ?? null) : null;
      activeUserId.current = nextUser?.id ?? null;
      rememberUser(nextUser);
      setUser(nextUser);
      setStatus(nextUser === null ? "guest" : "authenticated");
      if (nextUser !== null) {
        flushFor(nextUser);
      }
    },
    [flushFor],
  );

  const markOffline = useCallback(() => {
    // Someone already signed in stays signed in: their results wait in the
    // queue instead of quietly becoming guest results.
    const known = rememberedUser();
    activeUserId.current = known?.id ?? null;
    setUser(known);
    setSyncNotice(null);
    setStatus("offline");
  }, []);

  const retry = useCallback(async () => {
    if (rememberedUser() !== null) setStatus("loading");
    try {
      applySession(await bootstrapSession());
    } catch {
      markOffline();
    }
  }, [applySession, markOffline]);
  const retryRef = useRef(retry);
  useEffect(() => {
    retryRef.current = retry;
  }, [retry]);

  useEffect(() => {
    let active = true;
    void bootstrapSession().then(
      (snapshot) => {
        if (active) {
          applySession(snapshot);
        }
      },
      () => {
        if (active) {
          markOffline();
        }
      },
    );
    return () => {
      active = false;
    };
  }, [applySession, markOffline]);

  useEffect(() => {
    if (status !== "offline") return undefined;
    let tries = 0;
    let stopped = false;
    const timer = window.setInterval(() => {
      tries += 1;
      if (tries > MAX_RETRIES) {
        window.clearInterval(timer);
        return;
      }
      void bootstrapSession().then(
        (snapshot) => {
          if (!stopped) applySession(snapshot);
        },
        () => undefined,
      );
    }, RETRY_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [applySession, status]);

  // Another tab signed in or out. The browser has one session, so this tab
  // must follow, or it would save one person's results to another's account.
  useEffect(() => {
    const followOtherTab = (event: StorageEvent) => {
      if (event.key !== ACCOUNT_KEY && event.key !== null) return;
      const next = rememberedUser();
      if (next?.id === activeUserId.current) return;
      activeUserId.current = next?.id ?? null;
      setUser(next);
      setStatus(next === null ? "guest" : "loading");
      void retryRef.current();
    };
    window.addEventListener("storage", followOtherTab);
    return () => {
      window.removeEventListener("storage", followOtherTab);
    };
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || user === null) return undefined;
    const flush = () => {
      flushFor(user);
    };
    window.addEventListener("online", flush);
    window.addEventListener(SERVER_REACHED_EVENT, flush);
    return () => {
      window.removeEventListener("online", flush);
      window.removeEventListener(SERVER_REACHED_EVENT, flush);
    };
  }, [flushFor, status, user]);

  useEffect(() => {
    const expireSession = () => {
      activeUserId.current = null;
      rememberUser(null);
      setUser(null);
      setSyncNotice(null);
      setStatus("guest");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expireSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expireSession);
  }, []);

  const signIn = useCallback(
    async (username: string, password: string) => {
      applySession(await loginRequest(username, password));
    },
    [applySession],
  );

  const register = useCallback(
    async (username: string, password: string) => {
      applySession(await registerRequest(username, password));
    },
    [applySession],
  );

  const signOut = useCallback(async () => {
    const previousUserId = activeUserId.current;
    activeUserId.current = null;
    try {
      await logoutRequest();
      rememberUser(null);
      setUser(null);
      setSyncNotice(null);
      setStatus("guest");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setSyncNotice(null);
        setStatus("guest");
        return;
      }
      activeUserId.current = previousUserId;
      throw error;
    }
  }, []);

  const deleteAccount = useCallback(async (password: string) => {
    const previousUserId = activeUserId.current;
    activeUserId.current = null;
    try {
      await deleteAccountRequest(password);
      rememberUser(null);
      setUser(null);
      setSyncNotice(null);
      setStatus("guest");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setSyncNotice(null);
        setStatus("guest");
        return;
      }
      activeUserId.current = previousUserId;
      throw error;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      syncNotice,
      clearSyncNotice: () => setSyncNotice(null),
      signIn,
      register,
      signOut,
      deleteAccount,
      retry,
    }),
    [deleteAccount, register, retry, signIn, signOut, status, syncNotice, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
