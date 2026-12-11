import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../db';

export function useFila(barberId) {
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updating, setUpdating] = useState(false);
  const mutation = useRef(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    if (!barberId) return;
    const version = ++request.current;
    setLoading(true);
    setError('');
    try {
      const entries = await db.getQueueForBarber(barberId);
      if (request.current === version) setQueue(entries);
    } catch (err) {
      console.error(err);
      if (request.current === version) setError('Não foi possível carregar a fila. Tente atualizar.');
    } finally {
      if (request.current === version) setLoading(false);
    }
  }, [barberId]);

  useEffect(() => {
    setQueue([]);
    if (!barberId) return;
    refresh();
    const interval = setInterval(refresh, 30000);
    return () => {
      ++request.current;
      clearInterval(interval);
    };
  }, [barberId, refresh]);

  const updateEntry = async (entry, status) => {
    if (mutation.current) return;
    mutation.current = true;
    setUpdating(true);
    try {
      if (status === 'Confirmado') {
        const latestQueue = await db.getQueueForBarber(barberId);
        if (latestQueue.some(item => item.status === 'Confirmado')) {
          throw new Error('Já existe um cliente na cadeira. Conclua ou cancele o atendimento atual.');
        }
        if (!latestQueue.some(item => item.id === entry.id && item.status === 'Pendente')) {
          throw new Error('Esse cliente saiu da fila de espera.');
        }
      }
      await db.updateAgendamentoStatus(barberId, entry.id, status, entry.status);
    } finally {
      await refresh();
      mutation.current = false;
      setUpdating(false);
    }
  };

  return {
    activeClient: queue.find(entry => entry.status === 'Confirmado'),
    waitingList: queue.filter(entry => entry.status === 'Pendente'),
    loading, error, updating, refresh, updateEntry
  };
}
