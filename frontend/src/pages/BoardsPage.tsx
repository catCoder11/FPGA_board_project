import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Cpu, Loader2, RotateCw, Zap } from 'lucide-react';
import { BoardCard } from '../components/boards/BoardCard';
import { SegmentedTabs, type TabOption } from '../components/boards/SegmentedTabs';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { useBoards } from '../hooks/useBoards';
import { useSession } from '../session/SessionProvider';
import { useStartSession } from '../session/useStartSession';
import { pickAnyFree } from '../lib/boards';
import { cn } from '../lib/cn';

/** В лаборатории один тип плат — показываем его подписью под заголовком, а не отдельной плашкой */
const BOARD_KIT = 'Cyclone V GX Starter Kit';

type Filter = 'all' | 'free';

const headerCta =
  'focus-ring inline-flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full px-7 text-[17px] font-semibold transition-all duration-200 active:scale-[0.98] sm:w-auto';

export function BoardsPage() {
  const { boards, loading, error, reload } = useBoards();
  const { session } = useSession();
  const { start, startingId } = useStartSession();
  const [filter, setFilter] = useState<Filter>('all');

  const visible = useMemo(
    () => (filter === 'free' ? boards.filter((b) => b.status === 'free' || b.id === session?.boardId) : boards),
    [boards, filter, session],
  );

  // ближайшее освобождение среди занятых (время в формате «чч:мм» сравнивается как строка)
  const nearest =
    boards
      .filter((b) => b.status === 'busy' && b.freeAt)
      .map((b) => b.freeAt!)
      .sort()[0] ?? '—';
  const freeCount = boards.filter((b) => b.status === 'free').length;
  const anyFree = pickAnyFree(boards);

  const filters: TabOption<Filter>[] = [
    { value: 'all', label: 'Все', count: loading ? undefined : boards.length },
    { value: 'free', label: 'Свободные', count: loading ? undefined : freeCount },
  ];

  return (
    <>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[44px] font-bold leading-none tracking-[-0.04em] sm:text-[52px]">Платы</h1>
          {!loading && !error && (
            <p className="mt-3 text-base text-muted">
              <span className="font-semibold text-brand-text">Свободно {freeCount}</span> из {boards.length} · {BOARD_KIT}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center lg:justify-end">
          <SegmentedTabs label="Фильтр плат" options={filters} value={filter} onChange={setFilter} className="w-full sm:w-auto" />
          {/* Главное действие: большинству студентов неважен номер стенда */}
          {session ? (
            <Link to={`/boards/${session.boardId}`} className={cn(headerCta, 'bg-ink text-white hover:bg-ink-hover')}>
              Вернуться к стенду
              <ArrowRight className="size-[18px]" />
            </Link>
          ) : (
            anyFree && (
              <Button
                size="lg"
                onClick={() => void start(anyFree)}
                disabled={startingId !== null}
                leftIcon={startingId ? <Loader2 className="size-5 animate-spin" /> : <Zap className="size-5" />}
                className="w-full sm:w-auto"
              >
                Занять любую свободную
              </Button>
            )
          )}
        </div>
      </div>

      {error ? (
        <EmptyState
          className="mt-8"
          variant="dashed"
          icon={<Cpu className="size-6" />}
          title={error}
          action={
            <Button variant="outline" onClick={() => void reload()} leftIcon={<RotateCw className="size-[18px]" />}>
              Повторить
            </Button>
          }
        />
      ) : loading ? (
        <ul aria-busy className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="h-[380px] animate-pulse rounded-card bg-white/70" />
          ))}
        </ul>
      ) : visible.length > 0 ? (
        <ul className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((board) => (
            <li key={board.id}>
              <BoardCard
                board={board}
                mine={board.id === session?.boardId}
                locked={session !== null && board.id !== session.boardId}
                starting={startingId === board.id}
                onStart={start}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          className="mt-8"
          variant="dashed"
          icon={<Cpu className="size-6" />}
          title="Все платы заняты"
          description={
            <>
              Ближайшая — в <span className="font-mono">{nearest}</span>
            </>
          }
          action={
            <Button variant="outline" onClick={() => setFilter('all')}>
              Показать все
            </Button>
          }
        />
      )}
    </>
  );
}
