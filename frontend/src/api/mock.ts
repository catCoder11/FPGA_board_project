/**
 * Мок-реализация API для разработки без бэкенда.
 *
 * Сценарии для проверки состояний — параметр ?demo=… в адресе (запоминается до закрытия вкладки):
 *   ?demo=offline   — стенд теряет связь через 5 с после открытия
 *   ?demo=nocamera  — камера стенда недоступна
 *   ?demo=taken     — плату «перехватывают» в момент нажатия «Начать работу»
 *   ?demo=fail      — прошивка всегда заканчивается ошибкой
 *   ?demo=live      — при каждом обновлении списка у одной чужой платы меняется статус
 *   ?session=60     — длительность сеанса в секундах (проверка предупреждений таймера)
 */
import { SESSION_SECONDS } from '../lib/session';
import { LOG_ERROR, LOG_PROGRESS, LOG_SUCCESS } from './mockLog';
import { ApiError, type BoardCastApi, type Board, type BoardHealth, type FirmwareRef } from './types';

const DEMO_KEY = 'boardcast.demo';
const RECENT_KEY = 'boardcast.recentFirmware';

function readDemo(): { flags: Set<string>; sessionSeconds: number } {
  let stored: { flags: string[]; sessionSeconds?: number } = { flags: [] };
  try {
    stored = JSON.parse(sessionStorage.getItem(DEMO_KEY) ?? '{"flags":[]}');
  } catch {
    /* хранилище недоступно */
  }
  const params = new URLSearchParams(window.location.search);
  const demo = params.get('demo');
  const session = Number(params.get('session'));
  if (demo) stored.flags = demo.split(',');
  if (session > 0) stored.sessionSeconds = session;
  try {
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(stored));
  } catch {
    /* ignore */
  }
  return { flags: new Set(stored.flags), sessionSeconds: stored.sessionSeconds ?? SESSION_SECONDS };
}

const demo = readDemo();
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Модель ПЛИС на всех стендах — в лаборатории один тип плат (Cyclone V GX Starter Kit) */
const CHIP = '5CGXFC5C6F27C7';

/** Статусы 20 стендов: f — свободна, b — занята (с временем освобождения), o — не в сети */
const LAYOUT: Array<'f' | ['b', string] | 'o'> = [
  'f', ['b', '14:30'], 'f', 'o', ['b', '15:10'],
  'f', 'f', ['b', '14:45'], 'f', ['b', '16:00'],
  'f', 'f', ['b', '15:30'], 'f', 'o',
  ['b', '14:20'], 'f', ['b', '15:50'], 'f', 'f',
];

const boards: Board[] = LAYOUT.map((slot, i) => {
  const id = String(i + 1).padStart(2, '0');
  const base = { id, name: `Стенд ${id}`, chip: CHIP };
  if (slot === 'f') return { ...base, status: 'free' };
  if (slot === 'o') return { ...base, status: 'offline' };
  return { ...base, status: 'busy', freeAt: slot[1] };
});

/** Плата текущего пользователя — «другие студенты» её не трогают */
let myBoardId: string | null = null;

/** ?demo=live: другие студенты занимают и освобождают платы */
function simulateOtherStudents() {
  const candidates = boards.filter((b) => b.status !== 'offline' && b.id !== myBoardId);
  const board = candidates[Math.floor(Math.random() * candidates.length)];
  if (!board) return;
  if (board.status === 'free') {
    board.status = 'busy';
    board.freeAt = new Date(Date.now() + SESSION_SECONDS * 1000).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } else {
    board.status = 'free';
    board.freeAt = undefined;
  }
}

const health = new Map<string, BoardHealth>();
const listeners = new Map<string, Set<(h: BoardHealth) => void>>();

function getHealth(id: string): BoardHealth {
  if (!health.has(id)) {
    const board = boards.find((b) => b.id === id);
    health.set(id, {
      online: board?.status !== 'offline',
      camera: !demo.flags.has('nocamera'),
    });
  }
  return health.get(id)!;
}

function setHealth(id: string, next: BoardHealth) {
  health.set(id, next);
  listeners.get(id)?.forEach((cb) => cb(next));
}

function readRecent(): FirmwareRef[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function writeRecent(list: FirmwareRef[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export const mockApi: BoardCastApi = {
  async login(login, password) {
    await delay(600);
    if (!login || password.length < 4) throw new ApiError('auth', 'Неверный логин или пароль');
    return { login, name: '[Фамилия И. О.]', initials: 'ИО' };
  },

  async getBoards() {
    await delay(250);
    if (demo.flags.has('live')) simulateOtherStudents();
    return boards.map((b) => ({ ...b }));
  },

  async startSession(boardId) {
    await delay(400);
    const board = boards.find((b) => b.id === boardId);
    if (!board) throw new ApiError('not_found', 'Стенд не найден');
    if (board.status === 'offline') throw new ApiError('board_offline', 'Стенд не в сети');
    if (board.status === 'busy' || demo.flags.has('taken')) {
      board.status = 'busy';
      // «перехватили»: освободится через полный сеанс от текущего момента
      board.freeAt = new Date(Date.now() + SESSION_SECONDS * 1000).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      throw new ApiError('board_taken', `${board.name} только что заняли`);
    }
    board.status = 'busy';
    myBoardId = boardId;
    return { boardId, endsAt: Date.now() + demo.sessionSeconds * 1000 };
  },

  async releaseSession(boardId) {
    await delay(300);
    const board = boards.find((b) => b.id === boardId);
    if (board) {
      board.status = 'free';
      if (myBoardId === boardId) myBoardId = null;
      board.freeAt = undefined;
    }
  },

  async notifyWhenFree() {
    await delay(300);
  },

  watchBoard(boardId, cb) {
    if (!listeners.has(boardId)) listeners.set(boardId, new Set());
    listeners.get(boardId)!.add(cb);
    cb(getHealth(boardId));

    const timer = demo.flags.has('offline')
      ? window.setTimeout(() => setHealth(boardId, { ...getHealth(boardId), online: false }), 5000)
      : undefined;

    return () => {
      listeners.get(boardId)?.delete(cb);
      window.clearTimeout(timer);
    };
  },

  async reconnectBoard(boardId) {
    await delay(1200);
    demo.flags.delete('offline');
    setHealth(boardId, { ...getHealth(boardId), online: true });
    return getHealth(boardId);
  },

  async refreshCamera(boardId) {
    await delay(900);
    demo.flags.delete('nocamera');
    setHealth(boardId, { ...getHealth(boardId), camera: true });
    return getHealth(boardId);
  },

  async uploadFirmware(file) {
    await delay(300);
    const ref: FirmwareRef = {
      id: `${Date.now()}-${file.name}`,
      name: file.name,
      sizeBytes: file.size,
      uploadedAt: Date.now(),
    };
    writeRecent([ref, ...readRecent().filter((r) => r.name !== ref.name)].slice(0, 3));
    return ref;
  },

  async recentFirmware() {
    return readRecent();
  },

  flash(_boardId, _firmwareId, { onLine, onDone }) {
    const fail = demo.flags.has('fail') || Math.random() < 0.2;
    const lines = [...LOG_PROGRESS, ...(fail ? LOG_ERROR : LOG_SUCCESS)];
    let step = 0;
    const id = window.setInterval(() => {
      const line = lines[step];
      step += 1;
      onLine(line, Math.round((step / lines.length) * 100));
      if (step >= lines.length) {
        window.clearInterval(id);
        onDone(fail ? 'error' : 'success');
      }
    }, 450);
    return () => window.clearInterval(id);
  },
};
