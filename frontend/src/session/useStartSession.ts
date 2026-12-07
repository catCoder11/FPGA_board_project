import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, type Board } from '../api';
import { useBoards } from '../hooks/useBoards';
import { useToast } from '../components/ui/Toast';
import { useSession } from './SessionProvider';

/** Занять плату: при успехе — на страницу стенда, при гонке — экран «Стенд занят» */
export function useStartSession() {
  const { startSession } = useSession();
  const { reload } = useBoards();
  const toast = useToast();
  const navigate = useNavigate();
  const [startingId, setStartingId] = useState<string | null>(null);

  const start = async (board: Board) => {
    setStartingId(board.id);
    try {
      await startSession(board.id);
      await reload();
      navigate(`/boards/${board.id}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      await reload();
      if (e instanceof ApiError && e.code === 'board_taken') {
        toast({ tone: 'warn', title: e.message, description: 'Выберите другую свободную плату.' });
        navigate(`/boards/${board.id}`);
      } else {
        toast({ tone: 'error', title: e instanceof ApiError ? e.message : 'Не удалось занять плату' });
      }
    } finally {
      setStartingId(null);
    }
  };

  return { start, startingId };
}
