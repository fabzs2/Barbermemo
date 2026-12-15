import React, { useState } from 'react';
import { QrCode } from 'lucide-react';

export default function QueuePosterButton({ barberId, barberName, className, disabled, onDownloaded }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const { downloadQueuePoster } = await import('../domain/queuePoster.js');
      await downloadQueuePoster(barberId, barberName);
      onDownloaded?.();
    } catch (err) {
      console.error(err);
      setError('Não foi possível baixar o cartaz. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="queue-poster-action">
      <button type="button" className={className} disabled={disabled || busy} onClick={download}
        aria-label={barberName ? `Baixar cartaz da fila de ${barberName} em PDF A4` : undefined}>
        <QrCode size={17} /> {busy ? 'Gerando PDF…' : 'Cartaz da fila (PDF)'}
      </button>
      {error && <p className="queue-poster-error" role="alert">{error}</p>}
    </div>
  );
}
