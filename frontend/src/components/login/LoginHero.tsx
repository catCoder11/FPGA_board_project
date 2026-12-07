import { TpuLogo } from '../ui/Logo';
import { StatusBadge } from '../ui/StatusBadge';
import { BoardIllustration } from '../ui/BoardIllustration';
import { cn } from '../../lib/cn';
import type { BoardStatus } from '../../api';

interface LoginHeroProps {
  /** null — статусы ещё загружаются */
  statuses: BoardStatus[] | null;
}

/** Сегменты шкалы загрузки лаборатории: свободные → занятые → не в сети */
const SEGMENTS: Array<{ status: BoardStatus; className: string }> = [
  { status: 'free', className: 'bg-brand' },
  { status: 'busy', className: 'bg-busy-dot' },
  { status: 'offline', className: 'bg-muted/25' },
];

export function LoginHero({ statuses }: LoginHeroProps) {
  const count = (status: BoardStatus) => statuses?.filter((s) => s === status).length ?? 0;
  const total = statuses?.length ?? 0;

  return (
    <section className="relative flex flex-col overflow-hidden rounded-card bg-[radial-gradient(70%_55%_at_85%_15%,#2a6b3a_0%,var(--color-forest)_45%,var(--color-night)_100%)] p-6 text-white sm:p-10 lg:min-h-[640px] lg:p-12">
      <TpuLogo pill className="self-start" />

      {/* Иллюстрация — только на широких экранах; занимает всё свободное место и стоит по центру между логотипом и заголовком */}
      <div className="flex flex-1 items-center justify-center py-12 max-lg:hidden">
        <div className="relative w-full max-w-[520px]">
          <div
            aria-hidden
            className="-rotate-2 rounded-card border border-white/10 bg-[#141614]/80 p-10 shadow-[0_40px_80px_-24px_rgb(0_0_0/0.7)] backdrop-blur"
          >
            <BoardIllustration active leds className="w-full" />
          </div>
          <StatusBadge kind="live" className="absolute left-4 top-4" />

          {/* Загрузка лаборатории: текст + шкала (зелёное — свободные, оранжевое — занятые, серое — не в сети) */}
          {statuses && total > 0 && (
            <div className="absolute -bottom-8 -left-2 w-[280px] rounded-2xl bg-white px-4 py-3 text-ink shadow-[0_16px_40px_-12px_rgb(0_0_0/0.6)]">
              <p className="text-[15px]">
                Свободно сейчас: <b className="font-bold">{count('free')}</b>
                <span className="text-muted"> из {total}</span>
              </p>
              <div
                role="img"
                aria-label={`Свободно ${count('free')}, занято ${count('busy')}, не в сети ${count('offline')}`}
                className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full"
              >
                {SEGMENTS.map(({ status, className }) =>
                  count(status) > 0 ? (
                    <span key={status} className={cn('h-full first:rounded-l-full last:rounded-r-full', className)} style={{ flexGrow: count(status) }} />
                  ) : null,
                )}
              </div>
              <p aria-hidden className="mt-2 flex gap-3 text-xs text-muted">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-busy-dot" />
                  занято {count('busy')}
                </span>
                {count('offline') > 0 && (
                  <span className="flex items-center gap-1">
                    <span className="size-2 rounded-full bg-muted/25" />
                    не в сети {count('offline')}
                  </span>
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 lg:mt-0">
        <h1 className="text-[56px] font-extrabold leading-[0.92] tracking-[-0.04em] sm:text-[72px] lg:text-[88px]">
          Board
          <br />
          <span className="text-brand-light">Cast</span>
        </h1>
        <p className="mt-4 text-base text-white/80 sm:text-lg">Удалённая лаборатория ПЛИС</p>
      </div>
    </section>
  );
}
