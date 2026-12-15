import { useCallback, useEffect, useState } from 'react';

const steps = ['started', 'configured', 'shared', 'attendance', 'closed'];

function readProgress(prefix) {
  if (!prefix) return {};
  try {
    return Object.fromEntries(steps.filter(step => localStorage.getItem(prefix + step) === '1').map(step => [step, true]));
  } catch {
    return {};
  }
}

export function useFirstAccess(barberId, attendanceCount) {
  const prefix = barberId ? `barbermemo:first-access:${barberId}:` : null;
  const [sessionProgress, setSessionProgress] = useState({});
  const progress = sessionProgress[barberId] ?? readProgress(prefix);

  const mark = useCallback(step => {
    if (!prefix) return;
    try {
      localStorage.setItem(prefix + step, '1');
    } catch {
      // Keep progress in this session if browser storage is unavailable.
    }
    setSessionProgress(previous => {
      const current = previous[barberId] ?? readProgress(prefix);
      return { ...previous, [barberId]: { ...current, [step]: true } };
    });
  }, [barberId, prefix]);

  useEffect(() => {
    if (attendanceCount === 0 && !progress.started) mark('started');
  }, [attendanceCount, mark, progress.started]);

  useEffect(() => {
    if (!prefix) return;
    const sync = event => {
      if (!event.key?.startsWith(prefix)) return;
      setSessionProgress(previous => ({
        ...previous, [barberId]: { ...previous[barberId], ...readProgress(prefix) }
      }));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [barberId, prefix]);

  return {
    visible: Boolean(prefix && !progress.closed && (progress.started || attendanceCount === 0)),
    configured: Boolean(progress.configured),
    shared: Boolean(progress.shared),
    attendance: Boolean(progress.attendance || attendanceCount > 0),
    mark
  };
}
