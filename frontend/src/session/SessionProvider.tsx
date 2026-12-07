import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { api, type Session, type User } from '../api';
import { syncClock } from '../hooks/useCountdown';
import { EMPTY_AUTH, loadAuth, saveAuth, type AuthState } from '../lib/authStorage';

interface SessionContextValue {
  user: User | null;
  session: Session | null;
  /** remember — «Запомнить меня»: хранить вход 30 дней, а не до закрытия браузера */
  signIn: (user: User, remember: boolean) => void;
  signOut: () => Promise<void>;
  /** Бросает ApiError, если плату заняли или она не в сети */
  startSession: (boardId: string) => Promise<Session>;
  /** `afterRelease` выполняется до сброса сеанса — например, обновить список плат без мигания */
  releaseSession: (afterRelease?: () => Promise<void>) => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => loadAuth());

  const update = useCallback((next: AuthState) => {
    saveAuth(next);
    setState(next);
  }, []);

  const releaseSession = useCallback(async (afterRelease?: () => Promise<void>) => {
    if (state.session) await api.releaseSession(state.session.boardId);
    await afterRelease?.();
    update({ ...state, session: null });
  }, [state, update]);

  const value = useMemo<SessionContextValue>(
    () => ({
      user: state.user,
      session: state.session,
      signIn: (user, remember) => update({ user, session: null, remember }),
      signOut: async () => {
        if (state.session) await api.releaseSession(state.session.boardId);
        update(EMPTY_AUTH);
      },
      startSession: async (boardId) => {
        const session = await api.startSession(boardId);
        syncClock();
        update({ ...state, session });
        return session;
      },
      releaseSession,
    }),
    [state, update, releaseSession],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession вызван вне SessionProvider');
  return ctx;
}
