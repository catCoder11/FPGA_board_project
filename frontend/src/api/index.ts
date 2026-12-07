import { mockApi } from './mock';
import type { BoardCastApi } from './types';

/**
 * Единая точка доступа к бэкенду.
 * Когда появится сервер, здесь подставляется реальная реализация BoardCastApi
 * (REST + WebSocket для лога прошивки и состояния стенда) — компоненты не меняются.
 */
export const api: BoardCastApi = mockApi;

export * from './types';
