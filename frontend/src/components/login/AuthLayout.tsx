import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { LoginHero } from './LoginHero';
import { PageBackground } from '../layout/PageBackground';
import { useSession } from '../../session/SessionProvider';
import { api, type BoardStatus } from '../../api';

/** Каркас экранов входа: тёмный блок с иллюстрацией + форма. Вошедших отправляет к платам. */
export function AuthLayout() {
  const { user } = useSession();
  const [statuses, setStatuses] = useState<BoardStatus[] | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .getBoards()
      .then((boards) => alive && setStatuses(boards.map((b) => b.status)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (user) return <Navigate to="/boards" replace />;

  return (
    <PageBackground>
      <main className="mx-auto grid min-h-dvh max-w-[1440px] gap-3 p-3 sm:gap-6 sm:p-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-stretch lg:gap-10">
        <LoginHero statuses={statuses} />
        <div className="flex items-start justify-center lg:items-center">
          <Outlet />
        </div>
      </main>
    </PageBackground>
  );
}
