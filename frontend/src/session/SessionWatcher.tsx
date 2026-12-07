import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCountdown } from '../hooks/useCountdown';
import { useBoards } from '../hooks/useBoards';
import { useToast } from '../components/ui/Toast';
import { CRITICAL_AT, WARN_AT } from '../lib/session';
import { useSession } from './SessionProvider';

/**
 * Следит за временем сеанса: предупреждает за 10 и 2 минуты,
 * по истечении освобождает плату и возвращает к списку.
 * Ничего не рисует — отдельный компонент, чтобы ежесекундный тик не перерисовывал страницу.
 */
export function SessionWatcher() {
  const { session, releaseSession } = useSession();
  const { reload } = useBoards();
  const toast = useToast();
  const navigate = useNavigate();
  const seconds = useCountdown(session?.endsAt ?? null);
  const warned = useRef<{ endsAt: number | null; warn: boolean; critical: boolean }>({
    endsAt: null,
    warn: false,
    critical: false,
  });

  useEffect(() => {
    if (!session) return;
    const w = warned.current;
    if (w.endsAt !== session.endsAt) {
      // новый сеанс; если открыт уже в «жёлтой зоне» (например, после F5) — не дублируем старые предупреждения
      const left = Math.round((session.endsAt - Date.now()) / 1000);
      warned.current = { endsAt: session.endsAt, warn: left <= WARN_AT, critical: left <= CRITICAL_AT };
      return;
    }

    if (seconds <= 0) {
      warned.current.endsAt = null;
      navigate('/boards');
      // уведомляем после фактического освобождения, чтобы карточка уже показывала «Свободна»
      void releaseSession(reload).then(() =>
        toast({
          tone: 'warn',
          title: 'Время сеанса истекло',
          description: 'Плата освобождена. Можно занять свободную плату снова.',
        }),
      );
      return;
    }
    if (seconds <= CRITICAL_AT && !w.critical) {
      w.critical = w.warn = true;
      toast({ tone: 'error', title: 'Осталось 2 минуты', description: 'Сохраните лог — затем плата освободится.' });
    } else if (seconds <= WARN_AT && !w.warn) {
      w.warn = true;
      toast({ tone: 'warn', title: 'До конца сеанса 10 минут' });
    }
  }, [seconds, session, releaseSession, reload, toast, navigate]);

  return null;
}
