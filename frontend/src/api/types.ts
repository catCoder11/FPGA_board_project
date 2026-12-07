export type BoardStatus = 'free' | 'busy' | 'offline';

export interface Board {
  id: string;
  name: string;
  chip: string;
  status: BoardStatus;
  /** Когда освободится занятая плата, «чч:мм» */
  freeAt?: string;
  /** Последний кадр с камеры стенда (если камера отдаёт снимки) */
  snapshotUrl?: string;
}

export interface User {
  login: string;
  name: string;
  initials: string;
}

export interface Session {
  boardId: string;
  /** Конец сеанса, timestamp в мс */
  endsAt: number;
}

export interface BoardHealth {
  online: boolean;
  camera: boolean;
}

/** Файл прошивки, уже загруженный на сервер */
export interface FirmwareRef {
  id: string;
  name: string;
  sizeBytes: number;
  uploadedAt: number;
}

export type LogTone = 'muted' | 'default' | 'success' | 'error';

export interface LogLine {
  text: string;
  tone: LogTone;
}

export type FlashResult = 'success' | 'error';

export interface FlashHandlers {
  onLine: (line: LogLine, progress: number) => void;
  onDone: (result: FlashResult) => void;
}

/** Контракт с бэкендом. Сейчас реализован моком (mock.ts); реальная версия — REST + WebSocket. */
export interface BoardCastApi {
  /**
   * Вход по логину и паролю единого аккаунта ТПУ.
   * remember — «Запомнить меня»: сервер выдаёт долгоживущую httpOnly-cookie (30 дней) вместо сессионной.
   */
  login(login: string, password: string, remember: boolean): Promise<User>;

  getBoards(): Promise<Board[]>;
  startSession(boardId: string): Promise<Session>;
  releaseSession(boardId: string): Promise<void>;
  notifyWhenFree(boardId: string): Promise<void>;

  /** Подписка на состояние стенда (связь, камера). Возвращает функцию отписки. */
  watchBoard(boardId: string, cb: (health: BoardHealth) => void): () => void;
  reconnectBoard(boardId: string): Promise<BoardHealth>;
  refreshCamera(boardId: string): Promise<BoardHealth>;

  uploadFirmware(file: File): Promise<FirmwareRef>;
  recentFirmware(): Promise<FirmwareRef[]>;
  /** Запускает прошивку; строки лога приходят потоком. Возвращает функцию отмены. */
  flash(boardId: string, firmwareId: string, handlers: FlashHandlers): () => void;
}

export class ApiError extends Error {
  constructor(
    public readonly code: 'auth' | 'not_found' | 'board_taken' | 'board_offline',
    message: string,
  ) {
    super(message);
  }
}
