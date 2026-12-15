import React, { useRef, useState } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Plus, Search, CalendarDays, Users, Scissors, Copy, Check, ArrowRight, MessageSquare } from 'lucide-react';
import QueuePosterButton from '../components/QueuePosterButton';
import FirstAccessGuide from '../components/FirstAccessGuide';

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

function RequestConfirmation({ entry }) {
  if (entry.status !== 'Pendente') return null;
  const digits = entry.cliente?.telefone?.replace(/\D/g, '') ?? '';
  const national = /^55\d{10,11}$/.test(digits) ? digits.slice(2) : digits;
  const appointment = new Date(entry.dataHora);
  if (!/^[1-9]\d{9,10}$/.test(national) || !entry.dataHora || Number.isNaN(appointment.getTime())) return null;

  const name = entry.cliente.nome?.trim();
  const greeting = name ? `Olá, ${name}!` : 'Olá!';
  const message = [
    `${greeting} Você confirma seu agendamento?`,
    `Serviço: ${entry.servicos?.trim() || 'Atendimento'}`,
    `Dia: ${dateFormat.format(appointment)}`,
    `Horário: ${timeFormat.format(appointment)}`
  ].join('\n');

  return (
    <a className="secondary-action appointment-confirmation" href={`https://wa.me/55${national}?text=${encodeURIComponent(message)}`}
      target="_blank" rel="noopener noreferrer" aria-label={name ? `Pedir confirmação para ${name} pelo WhatsApp` : 'Pedir confirmação pelo WhatsApp'}>
      <MessageSquare size={16} aria-hidden="true" /> Pedir confirmação
    </a>
  );
}

function TodayCard({ entry, label, scheduled = false, children }) {
  return (
    <div className="today-card">
      <p className="eyebrow">{label}</p>
      <h3>{entry.cliente?.nome || 'Cliente'}</h3>
      <p className="today-details">
        {scheduled && <time dateTime={entry.dataHora}>{timeFormat.format(new Date(entry.dataHora))}</time>}
        <span>{entry.servicos}</span>
        {scheduled && <span>{entry.status}</span>}
      </p>
      {children && <div className="today-actions">{children}</div>}
    </div>
  );
}

function TodayQueue({ fila, openAttendance }) {
  const { activeClient, waitingList, loading, error, updating, refresh, updateEntry } = fila;
  const [callError, setCallError] = useState('');
  const next = waitingList[0];

  const callNext = async () => {
    setCallError('');
    try {
      await updateEntry(next, 'Confirmado');
    } catch (err) {
      setCallError(err instanceof Error ? err.message : 'Não foi possível chamar o cliente. Tente novamente.');
    }
  };

  return (
    <>
      {error && <p className="today-error" role="alert">{error} <button className="text-action" onClick={refresh}>Atualizar fila</button></p>}
      {callError && <p className="today-error" role="alert">{callError}</p>}
      {activeClient && (
        <TodayCard entry={activeClient} label="Na cadeira">
          {activeClient.clienteId && <button className="primary-action" onClick={() => openAttendance(activeClient)}>Concluir corte <ArrowRight size={16} /></button>}
        </TodayCard>
      )}
      {next && (
        <TodayCard entry={next} label="Próximo da fila">
          {!activeClient && <button className="primary-action" disabled={updating || Boolean(error)} onClick={callNext}>Chamar próximo <ArrowRight size={16} /></button>}
        </TodayCard>
      )}
      {!activeClient && !next && !error && (
        <p className="empty-copy" role="status">{loading ? 'Carregando a fila…' : 'Ninguém na cadeira ou aguardando na fila.'}</p>
      )}
    </>
  );
}

function TodayAgenda({ appointments, loading, error, refresh, updateStatus, openAttendance }) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const ordered = [...appointments].sort((a, b) => new Date(a.dataHora) - new Date(b.dataHora));
  const next = ordered.find(entry => entry.status === 'Pendente' || entry.status === 'Confirmado');

  const confirmNext = async () => {
    setConfirming(true);
    setConfirmError('');
    try {
      await updateStatus(next.id, 'Confirmado', 'Pendente');
    } catch {
      setConfirmError('Não foi possível confirmar esse horário. Confira o status e tente novamente.');
    } finally {
      setConfirming(false);
    }
  };

  if (error) return <p className="today-error" role="alert">Não foi possível carregar a agenda. <button className="text-action" onClick={refresh}>Atualizar agenda</button></p>;
  if (!ordered.length && loading) return <p className="empty-copy" role="status">Carregando seus horários…</p>;

  return (
    <>
      {confirmError && <p className="today-error" role="alert">{confirmError}</p>}
      {next ? (
        <TodayCard entry={next} label="Próximo horário" scheduled>
          <RequestConfirmation entry={next} />
          {next.status === 'Pendente' && <button className="secondary-action" disabled={confirming} onClick={confirmNext}>{confirming ? 'Confirmando…' : 'Confirmar horário'}</button>}
          {next.clienteId && <button className="primary-action" disabled={confirming} onClick={() => openAttendance(next)}>Iniciar atendimento <ArrowRight size={16} /></button>}
        </TodayCard>
      ) : (
        <p className="empty-copy">Nenhum horário pendente ou confirmado para hoje.</p>
      )}
      <div className="appointment-rows">
        {ordered.filter(entry => entry.id !== next?.id).map(entry => (
          <div className="appointment-list-item" key={entry.id}>
            <button type="button" className="appointment-row" onClick={() => navigate(entry.clienteId ? `/clientes/${entry.clienteId}` : '/agendamentos')}>
              <time dateTime={entry.dataHora}>{timeFormat.format(new Date(entry.dataHora))}</time>
              <span><strong>{entry.cliente?.nome || 'Cliente'}</strong><small>{entry.servicos}</small></span>
              <span className="status-label">{entry.status}</span>
            </button>
            <RequestConfirmation entry={entry} />
          </div>
        ))}
      </div>
    </>
  );
}

export default function BarberDashboard() {
  const {
    currentUser, clientes, proximosRetornos, stats, hasStats, agendamentos, searchQuery, setSearchQuery,
    isDataLoading, isAgendamentosLoading, agendaError, fila, firstAccess, refreshAgendamentos, updateAgendamentoStatus
  } = useOutletContext();
  const navigate = useNavigate();
  const [copyState, setCopyState] = useState('');
  const [selectingClient, setSelectingClient] = useState(false);
  const clientSearch = useRef(null);
  const queueMode = currentUser.modeloAtendimento === 'fila';
  const openAttendance = entry => navigate(`/clientes/${entry.clienteId}/atendimentos/novo`, {
    state: { appointmentId: entry.id, returnToToday: true }
  });
  const bookingUrl = `${window.location.origin}/agendar/${currentUser.id}`;
  const markShared = () => {
    if (firstAccess.visible) firstAccess.mark('shared');
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      setCopyState('Link copiado');
      markShared();
    } catch {
      setCopyState('Não foi possível copiar. Selecione o link acima.');
    }
  };
  const poster = queueMode ? { barberId: currentUser.id, barberName: currentUser.nome, onDownloaded: markShared } : null;
  const startFirstAttendance = () => {
    if (!stats.totalClientes) {
      navigate('/clientes/novo', { state: { startAttendance: true } });
      return;
    }
    setSelectingClient(true);
    clientSearch.current?.focus();
  };
  const openClient = client => {
    if (!selectingClient) {
      navigate(`/clientes/${client.id}`);
      return;
    }
    const appointment = queueMode
      ? fila.activeClient?.clienteId === client.id && fila.activeClient
      : agendamentos.filter(entry => entry.clienteId === client.id && ['Pendente', 'Confirmado'].includes(entry.status))
        .sort((a, b) => new Date(a.dataHora) - new Date(b.dataHora))[0];
    if (appointment) openAttendance(appointment);
    else navigate(`/clientes/${client.id}/atendimentos/novo`, { state: { returnToToday: true } });
  };
  const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <div className="workspace-home">
      <header className="workspace-heading">
        <div><p className="eyebrow">{today}</p><h1>Hoje</h1><p>Olá, {currentUser.nome?.split(' ')[0]}.</p></div>
        {queueMode ? (
          <button className="primary-action" onClick={() => navigate('/agendamentos')}><Users size={18} /> Ver fila</button>
        ) : (
          <button className="primary-action" onClick={() => navigate('/agendamentos/novo')}><Plus size={18} /> Agendar horário</button>
        )}
      </header>
      {firstAccess.visible && (
        <FirstAccessGuide progress={firstAccess} configure={() => navigate('/settings')}
          copyLink={copyLink} copyError={Boolean(copyState && copyState !== 'Link copiado')} bookingUrl={bookingUrl}
          poster={poster} startAttendance={startFirstAttendance} hasClients={stats.totalClientes > 0} canStart={hasStats} />
      )}
      <div className="summary-grid" aria-busy={isDataLoading}>
        {[
          ['Clientes na carteira', stats.totalClientes, Users, isDataLoading],
          ['Cortes neste mês', stats.atendimentosMes, Scissors, isDataLoading],
          queueMode
            ? ['Aguardando na fila', fila.waitingList.length, Users, fila.loading || fila.error]
            : ['Horários hoje', agendamentos.length, CalendarDays, isAgendamentosLoading || agendaError]
        ].map(([label, value, Icon, pending]) => <div className="summary-item" key={label}><div><span>{label}</span><strong>{pending ? '—' : value}</strong></div><Icon size={21} strokeWidth={1.5} /></div>)}
      </div>
      <div className="home-columns">
        <section className="workspace-panel">
          <div className="panel-heading">
            <h2>{queueMode ? 'Fila de atendimento' : 'Agenda de hoje'}</h2>
            {!queueMode && <button className="text-action" onClick={() => navigate('/agendamentos')}>Ver agenda <ArrowUpRight size={16} /></button>}
          </div>
          {queueMode ? (
            <TodayQueue fila={fila} openAttendance={openAttendance} />
          ) : (
            <TodayAgenda appointments={agendamentos} loading={isAgendamentosLoading} error={agendaError}
              refresh={refreshAgendamentos} updateStatus={updateAgendamentoStatus} openAttendance={openAttendance} />
          )}
        </section>
        <section className="workspace-panel returns-panel"><div className="panel-heading"><div><p className="eyebrow">Relacionamento</p><h2>Hora de voltar</h2></div><span className="count-label">{proximosRetornos.length}</span></div><p className="panel-description">Clientes que estão no período de renovar o corte.</p>{isDataLoading ? <p className="empty-copy">Carregando retornos…</p> : proximosRetornos.length ? proximosRetornos.slice(0, 4).map(item => <button className="return-row" key={item.cliente.id} onClick={() => navigate(`/clientes/${item.cliente.id}`)}><span className="client-initial">{item.cliente.nome?.charAt(0)}</span><span><strong>{item.cliente.nome}</strong><small>{item.diasAtrasados > 0 ? `${item.diasAtrasados} dias após o retorno previsto` : 'Retorno previsto para hoje'}</small></span><ArrowUpRight size={16} /></button>) : <p className="empty-copy">Nenhum retorno previsto no momento. Os lembretes aparecem conforme o histórico de cada cliente.</p>}</section>
      </div>
      <section className="workspace-panel clients-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">Sua carteira</p><h2>Clientes</h2></div>
          {selectingClient ? (
            <button type="button" className="text-action" onClick={() => setSelectingClient(false)}>Cancelar seleção</button>
          ) : (
            <button type="button" className="text-action" onClick={() => navigate('/clientes/novo')}><Plus size={16} /> Novo cliente</button>
          )}
        </div>
        {selectingClient && <p className="panel-description" role="status">Selecione o cliente para registrar o atendimento.</p>}
        <div className="client-search"><Search size={18} /><input ref={clientSearch} aria-label="Buscar clientes" placeholder="Buscar por nome ou telefone" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} /></div>
        {isDataLoading ? <p className="empty-copy" role="status">Carregando clientes…</p> : clientes.length ? clientes.map(c => (
          <button type="button" className="client-table-row" key={c.id} onClick={() => openClient(c)}>
            <span className="client-initial">{c.nome?.charAt(0)}</span><strong>{c.nome}</strong><span>{c.telefone || 'Sem telefone'}</span><ArrowUpRight size={17} />
          </button>
        )) : <div className="empty-copy">{searchQuery ? 'Nenhum cliente encontrado. Tente outro nome ou telefone.' : 'Sua carteira começa com o primeiro cliente.'}</div>}
      </section>
      <section className="booking-strip">
        <div>
          <h2>{queueMode ? 'Link da fila' : 'Link de agendamento'}</h2>
          <p>{queueMode ? 'Compartilhe para seus clientes entrarem na fila.' : 'Compartilhe com seus clientes para receber agendamentos.'}</p>
          <a href={bookingUrl} target="_blank" rel="noreferrer">{bookingUrl}</a>
          <span role="status" className="copy-feedback">{copyState}</span>
        </div>
        <div className="booking-strip-actions">
          <button className="secondary-action" onClick={copyLink}>{copyState === 'Link copiado' ? <Check size={17}/> : <Copy size={17}/>} Copiar link</button>
          {poster && <QueuePosterButton {...poster} className="secondary-action" />}
        </div>
      </section>
    </div>
  );
}
