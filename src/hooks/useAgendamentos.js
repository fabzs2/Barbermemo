import { useState, useEffect, useCallback, useRef } from 'react';
import { db } from '../db';

export function useAgendamentos(barberId, selectedDate) {
  const dayKey = `${barberId}/${selectedDate}`;
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const refreshAgendamentos = useCallback(async () => {
    if (!barberId || !selectedDate) return;
    const version = ++request.current;
    setLoading(true);
    try {
      const data = await db.getAgendamentos(barberId, selectedDate);
      if (request.current === version) setResult({ dayKey, data });
    } catch (e) {
      console.error("Erro ao carregar agendamentos:", e);
      if (request.current === version) setResult({ dayKey, data: [], error: true });
    } finally {
      if (request.current === version) setLoading(false);
    }
  }, [barberId, selectedDate, dayKey]);

  useEffect(() => {
    refreshAgendamentos();
    return () => { ++request.current; };
  }, [refreshAgendamentos]);

  const addAgendamento = async (agendamento) => {
    const data = await db.addAgendamento(barberId, agendamento);
    await refreshAgendamentos();
    return data;
  };

  const updateAgendamentoStatus = async (id, status, previousStatus) => {
    try {
      return await db.updateAgendamentoStatus(barberId, id, status, previousStatus);
    } finally {
      await refreshAgendamentos();
    }
  };

  const deleteAgendamento = async (id) => {
    await db.deleteAgendamento(barberId, id);
    await refreshAgendamentos();
  };

  return {
    agendamentos: result?.dayKey === dayKey ? result.data : [],
    loading: loading || (Boolean(barberId && selectedDate) && result?.dayKey !== dayKey),
    error: result?.dayKey === dayKey && result.error,
    refreshAgendamentos,
    addAgendamento,
    updateAgendamentoStatus,
    deleteAgendamento
  };
}
