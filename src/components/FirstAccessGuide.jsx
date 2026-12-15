import React from 'react';
import { ArrowRight, Check, Copy } from 'lucide-react';
import QueuePosterButton from './QueuePosterButton';

function GuideStep({ position, title, description, done, children }) {
  return (
    <li className="first-access-step">
      <span className="first-access-step-number" data-done={done} aria-hidden="true">
        {done ? <Check size={15} /> : position}
      </span>
      <div>
        <h3>{title}</h3>
        {done ? <p className="first-access-done">Concluído</p> : (
          <>
            <p>{description}</p>
            <div className="first-access-actions">{children}</div>
          </>
        )}
      </div>
    </li>
  );
}

export default function FirstAccessGuide({ progress, configure, copyLink, copyError, bookingUrl, poster, startAttendance, hasClients, canStart }) {
  const total = [progress.configured, progress.shared, progress.attendance].filter(Boolean).length;

  if (total === 3) {
    return (
      <section className="workspace-panel first-access first-access-complete" aria-label="Guia de primeiro acesso">
        <h2><Check size={19} className="first-access-done" aria-hidden="true" /> Primeiro acesso concluído</h2>
        <button type="button" className="text-action" onClick={() => progress.mark('closed')}>Fechar guia</button>
      </section>
    );
  }

  return (
    <section className="workspace-panel first-access" aria-label="Guia de primeiro acesso">
      <div className="panel-heading">
        <h2>Primeiro acesso</h2>
        <span className="count-label" role="status">{total} de 3 etapas concluídas</span>
      </div>
      <ol className="first-access-steps">
        <GuideStep position={1} title="Configure serviços e horários" done={progress.configured}
          description="Revise o expediente, os serviços e o modo de atendimento.">
          <button type="button" className="text-action" onClick={configure}>Abrir configurações <ArrowRight size={15} /></button>
        </GuideStep>
        <GuideStep position={2} title={poster ? 'Compartilhe o link ou o QR' : 'Compartilhe o link'} done={progress.shared}
          description={poster ? 'Envie o link da fila aos clientes ou baixe o cartaz para o balcão.' : 'Envie o link para seus clientes agendarem pelo celular.'}>
          <button type="button" className="secondary-action" onClick={copyLink}><Copy size={15} /> Copiar link</button>
          {poster && <QueuePosterButton {...poster} className="secondary-action" />}
          {copyError && (
            <p role="alert">Não foi possível copiar. <a href={bookingUrl} target="_blank" rel="noreferrer">Abra o link para copiar o endereço.</a></p>
          )}
        </GuideStep>
        <GuideStep position={3} title="Registre o primeiro atendimento" done={progress.attendance}
          description={hasClients ? 'Escolha um cliente e salve a ficha do corte.' : 'Cadastre um cliente e continue para a ficha do corte.'}>
          <button type="button" className="text-action" disabled={!canStart} onClick={startAttendance}>
            {hasClients ? 'Escolher cliente' : 'Cadastrar cliente e continuar'} <ArrowRight size={15} />
          </button>
        </GuideStep>
      </ol>
    </section>
  );
}
