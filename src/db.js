import { mapUser } from './domain/access.js';
import { instrumentOperations } from './monitoring/index.js';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

function localDayBounds(dateString) {
  const start = dateString ? new Date(`${dateString}T00:00:00`) : new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return [start.toISOString(), end.toISOString()];
}

// Helper to convert base64 to Blob for Supabase Storage upload
function base64ToBlob(base64, mimeType) {
  const byteCharacters = atob(base64.split(',')[1]);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: mimeType });
}

async function signPhotos(photos) {
  return Promise.all(photos.map(async photo => {
    const marker='/storage/v1/object/public/barbermemo-photos/';
    const path=photo.includes(marker)?decodeURIComponent(photo.split(marker)[1].split('?')[0]):photo;
    if(path.startsWith('http')||path.startsWith('data:'))return '';
    const {data,error}=await supabase.storage.from('barbermemo-photos').createSignedUrl(path,3600);
    if(error)throw error;
    return data.signedUrl;
  }));
}

// Mappers to transform snake_case database schema to camelCase frontend schema
const mapClient = (c) => {
  if (!c) return null;
  return {
    id: c.id,
    nome: c.nome,
    telefone: c.telefone,
    intervaloDiasRetorno: c.intervalo_dias_retorno,
    barberId: c.barber_id
  };
};

const mapAtendimento = (a) => {
  if (!a) return null;
  return {
    id: a.id,
    clienteId: a.cliente_id,
    data: a.data,
    laterais: a.laterais,
    topo: a.topo,
    barba: a.barba,
    produtos: a.produtos,
    fotos: a.fotos || [],
    cliente: a.clientes ? mapClient(a.clientes) : undefined
  };
};

const mapAgendamento = (ag) => {
  if (!ag) return null;
  return {
    id: ag.id,
    clienteId: ag.cliente_id,
    dataHora: ag.data_hora,
    servicos: ag.servicos,
    status: ag.status,
    barberId: ag.barber_id,
    cliente: ag.clientes ? mapClient(ag.clientes) : undefined
  };
};

const operations = {
  getProfile: async (id) => {
    const {data,error}=await supabase.from('usuarios').select('*, barbearias(id,nome,plano,status,limite_barbeiros)').eq('id',id).maybeSingle();
    if(error)throw error;
    return mapUser(data);
  },
  // Authentication APIs
  login: async (email, senha) => {
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: email.toLowerCase().trim(),
      password: senha
    });

    if (authError) throw authError;

    const profile=await operations.getProfile(authData.user.id);
    if(!profile || !profile.ativo || profile.workspaceStatus==='suspended') { await supabase.auth.signOut(); throw new Error('Acesso pausado ou ainda não liberado. Entre em contato com o responsável.'); }
    return profile;
  },

  workspaceRequest: async (action, values = {}, method = 'POST') => {
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw new Error('Sessão expirada. Entre novamente.');
    const url=method==='GET'?'/api/workspaces'+(values.workspaceId?'?workspaceId='+encodeURIComponent(values.workspaceId):''):'/api/workspaces';
    const res=await fetch(url,{method,headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},...(method==='GET'?{}:{body:JSON.stringify({action,...values})})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Não foi possível concluir a operação.');
    return data;
  },
  maintenanceRequest: async (action) => {
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw new Error('Sessão expirada. Entre novamente.');
    const res=await fetch('/api/operations',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action})});
    const result=await res.json();if(!res.ok)throw new Error(result.error||'Não foi possível concluir a operação.');return result;
  },

  getClientes: async (barberId, query = '') => {
    const cleanQuery = query.toLowerCase().trim();
    let dbQuery = supabase
      .from('clientes')
      .select('*, atendimentos(id, data, laterais)')
      .eq('barber_id', barberId);

    if (cleanQuery) {
      // In Supabase, if query is present, we can filter using `or` and `ilike`
      dbQuery = dbQuery.or(`nome.ilike.%${cleanQuery}%,telefone.like.%${cleanQuery}%`);
    }

    const { data, error } = await dbQuery.order('nome', { ascending: true });
    if (error) throw error;
    
    return (data || []).map(c => {
      const clientCuts = (c.atendimentos || [])
        .sort((a, b) => new Date(b.data) - new Date(a.data));
      
      const mapped = mapClient(c);
      if (clientCuts.length > 0) {
        mapped.lastCut = mapAtendimento(clientCuts[0]);
      } else {
        mapped.lastCut = null;
      }
      return mapped;
    });
  },

  getCliente: async (barberId, id) => {
    const { data: cliente, error: clientError } = await supabase
      .from('clientes')
      .select('*')
      .eq('id', id)
      .eq('barber_id', barberId)
      .maybeSingle();

    if (clientError) throw clientError;
    if (!cliente) return null;

    const { data: atendimentos, error: atendError } = await supabase
      .from('atendimentos')
      .select('*')
      .eq('cliente_id', id)
      .order('data', { ascending: false });

    if (atendError) throw atendError;

    return {
      ...mapClient(cliente),
      atendimentos: await Promise.all((atendimentos || []).map(async a => ({...mapAtendimento(a),fotos:await signPhotos(a.fotos||[])})))
    };
  },

  addCliente: async (barberId, cliente) => {
    const { data, error } = await supabase
      .from('clientes')
      .insert({
        nome: cliente.nome,
        telefone: cliente.telefone.replace(/\D/g, ''),
        intervalo_dias_retorno: parseInt(cliente.intervaloDiasRetorno, 10) || 30,
        barber_id: barberId
      })
      .select()
      .single();

    if (error) throw error;
    return mapClient(data);
  },

  updateCliente: async (barberId, id, updatedFields) => {
    const { data, error } = await supabase
      .from('clientes')
      .update({
        nome: updatedFields.nome,
        telefone: updatedFields.telefone ? updatedFields.telefone.replace(/\D/g, '') : undefined,
        intervalo_dias_retorno: updatedFields.intervaloDiasRetorno ? parseInt(updatedFields.intervaloDiasRetorno, 10) : undefined
      })
      .eq('id', id)
      .eq('barber_id', barberId)
      .select()
      .single();

    if (error) throw error;
    return mapClient(data);
  },

  deleteCliente: async (barberId, id) => {
    const { error } = await supabase
      .from('clientes')
      .delete()
      .eq('id', id)
      .eq('barber_id', barberId);

    if (error) throw error;
    return true;
  },

  addAtendimento: async (barberId, atendimento) => {
    // Check if client belongs to this barber
    const { data: client, error: checkErr } = await supabase
      .from('clientes')
      .select('id')
      .eq('id', atendimento.clienteId)
      .eq('barber_id', barberId)
      .maybeSingle();

    if (checkErr) throw checkErr;
    if (!client) throw new Error("Cliente não encontrado ou não pertence a este barbeiro.");

    // Process and upload base64 images to Supabase Storage bucket 'barbermemo-photos'
    const uploadedUrls = [];
    if (atendimento.fotos && atendimento.fotos.length > 0) {
      for (const foto of atendimento.fotos) {
        if (foto.startsWith('data:image')) {
          try {
            const mime = foto.split(';')[0].split(':')[1];
            const blob = base64ToBlob(foto, mime);
            const ext = mime.split('/')[1] || 'jpg';
            const fileName = `${barberId}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}.${ext}`;
            
            const { error: uploadError } = await supabase.storage
              .from('barbermemo-photos')
              .upload(fileName, blob, { contentType: mime });
            
            if (uploadError) throw uploadError;
            
            uploadedUrls.push(fileName);
          } catch (e) {
            throw new Error("Não foi possível salvar a foto. Tente novamente.", {cause:e});
          }
        } else {
          uploadedUrls.push(foto);
        }
      }
    }

    const { data: newAtend, error: atendError } = await supabase
      .from('atendimentos')
      .insert({
        cliente_id: atendimento.clienteId,
        laterais: atendimento.laterais || '',
        topo: atendimento.topo || '',
        barba: atendimento.barba || '',
        produtos: atendimento.produtos || '',
        fotos: uploadedUrls
      })
      .select()
      .single();

    if (atendError) throw atendError;

    // Mark specific appointment as Concluído if ID is provided, otherwise cascade today's
    if (atendimento.appointmentId) {
      await supabase
        .from('agendamentos')
        .update({ status: 'Concluído' })
        .eq('id', atendimento.appointmentId);
    } else {
      const todayStr = new Date().toISOString().split('T')[0];
      await supabase
        .from('agendamentos')
        .update({ status: 'Concluído' })
        .eq('cliente_id', atendimento.clienteId)
        .eq('barber_id', barberId)
        .neq('status', 'Concluído')
        .gte('data_hora', `${todayStr}T00:00:00`)
        .lte('data_hora', `${todayStr}T23:59:59`);
    }

    return mapAtendimento(newAtend);
  },

  getProximosRetornos: async (barberId) => {
    // Fetch all clients of this barber and their atendimentos to compute return dates
    const { data: clients, error } = await supabase
      .from('clientes')
      .select('*, atendimentos(id, data)')
      .eq('barber_id', barberId);

    if (error) throw error;

    const list = [];
    
    (clients || []).forEach(cliente => {
      const clientCuts = (cliente.atendimentos || [])
        .sort((a, b) => new Date(b.data) - new Date(a.data));
      
      const mappedCliente = mapClient(cliente);

      if (clientCuts.length === 0) {
        return;
      }
      
      const lastCut = clientCuts[0];
      const timeDiff = new Date() - new Date(lastCut.data);
      const diasPassados = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
      const diasAtrasados = diasPassados - mappedCliente.intervaloDiasRetorno;
      const precisaRetorno = diasPassados >= (mappedCliente.intervaloDiasRetorno - 2);
      
      list.push({
        cliente: mappedCliente,
        diasPassados,
        diasAtrasados,
        precisaRetorno,
        ultimoCorte: {
          id: lastCut.id,
          data: lastCut.data
        }
      });
    });

    return list
      .filter(item => item.precisaRetorno)
      .sort((a, b) => b.diasAtrasados - a.diasAtrasados);
  },

  getAgendamentos: async (barberId, dateString) => {
    const [start, end] = localDayBounds(dateString);
    const { data, error } = await supabase
      .from('agendamentos')
      .select('*, clientes(*)')
      .eq('barber_id', barberId)
      .gte('data_hora', start)
      .lt('data_hora', end);

    if (error) throw error;
    return (data || []).map(mapAgendamento);
  },

  addAgendamento: async (barberId, agendamento) => {
    const { data, error } = await supabase
      .from('agendamentos')
      .insert({
        cliente_id: agendamento.clienteId,
        data_hora: agendamento.dataHora,
        servicos: agendamento.servicos || 'Corte',
        status: 'Pendente',
        barber_id: barberId
      })
      .select()
      .single();

    if (error) throw error;
    return mapAgendamento(data);
  },

  updateAgendamentoStatus: async (barberId, id, status, previousStatus) => {
    let query = supabase
      .from('agendamentos')
      .update({ status })
      .eq('id', id)
      .eq('barber_id', barberId);
    if (previousStatus) query = query.eq('status', previousStatus);
    const { data, error } = await query.select().single();

    if (error) throw error;
    return mapAgendamento(data);
  },

  deleteAgendamento: async (barberId, id) => {
    const { error } = await supabase
      .from('agendamentos')
      .delete()
      .eq('id', id)
      .eq('barber_id', barberId);

    if (error) throw error;
    return true;
  },

  getStats: async (barberId) => {
    const [clientesRes, atendimentosRes, atendimentosMesRes] = await Promise.all([
      supabase
        .from('clientes')
        .select('id', { count: 'exact', head: true })
        .eq('barber_id', barberId),
      supabase
        .from('atendimentos')
        .select('id, clientes!inner(barber_id)', { count: 'exact', head: true })
        .eq('clientes.barber_id', barberId),
      supabase
        .from('atendimentos')
        .select('id, clientes!inner(barber_id)', { count: 'exact', head: true })
        .eq('clientes.barber_id', barberId)
        .gte('data', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString())
    ]);

    if (clientesRes.error) throw clientesRes.error;
    if (atendimentosRes.error) throw atendimentosRes.error;
    if (atendimentosMesRes.error) throw atendimentosMesRes.error;

    return {
      totalClientes: clientesRes.count || 0,
      totalAtendimentos: atendimentosRes.count || 0,
      atendimentosMes: atendimentosMesRes.count || 0
    };
  },

  getAgendamentosRange: async (barberId, startDateStr, endDateStr) => {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('*, clientes(*)')
      .eq('barber_id', barberId)
      .gte('data_hora', `${startDateStr}T00:00:00`)
      .lte('data_hora', `${endDateStr}T23:59:59`);

    if (error) throw error;
    return (data || []).map(mapAgendamento);
  },

  getAtendimentosForMetrics: async (barberId) => {
    const { data, error } = await supabase
      .from('atendimentos')
      .select('*, clientes!inner(*)')
      .eq('clientes.barber_id', barberId)
      .order('data', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapAtendimento);
  },

  getAgendamentosConcluidos: async (barberId) => {
    const { data, error } = await supabase
      .from('agendamentos')
      .select('*, clientes!inner(*)')
      .eq('barber_id', barberId)
      .eq('status', 'Concluído')
      .order('data_hora', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapAgendamento);
  },

  getBarberPublicInfo: async (barberId) => {
    const {data,error}=await supabase.rpc('public_barber_profile',{p_barber:barberId});
    if(error)throw error; return data;
  },
  getAgendamentoPublic: async (token) => {
    const {data,error}=await supabase.rpc('public_booking_status',{p_token:token});
    if(error)throw error; return data;
  },
  getPublicAgendamentos: async (barberId,dateString) => {
    const {data,error}=await supabase.rpc('public_booked_slots',{p_barber:barberId,p_date:dateString});
    if(error)throw error; return (data||[]).map(mapAgendamento);
  },
  getPublicQueue: async (barberId) => {
    const {data,error}=await supabase.rpc('public_barber_queue',{p_barber:barberId});
    if(error)throw error; return (data||[]).map(mapAgendamento);
  },

  addPublicAgendamento: async (barberId, agendamento) => {
    const cleanPhone = agendamento.telefone.replace(/\D/g, '');
    
    const { data, error } = await supabase.rpc('create_public_booking', {
      p_barber_id: barberId,
      p_nome: agendamento.nome.trim(),
      p_telefone: cleanPhone,
      p_data_hora: new Date(agendamento.dataHora).toISOString(),
      p_servicos: agendamento.servicos || 'Corte'
    });

    if (error) throw error;
    
    return {
      id: data.id,
      trackingToken: data.tracking_token,
      clienteId: data.cliente_id,
      dataHora: data.data_hora,
      servicos: data.servicos,
      status: data.status,
      barberId: barberId
    };
  },

  updateBarberConfig: async (barberId, config) => {
    const { error } = await supabase
      .from('usuarios')
      .update({
        telefone: config.telefone,
        hora_inicio: config.horaInicio,
        hora_fim: config.horaFim,
        modelo_atendimento: config.modeloAtendimento,
        status_fila: config.statusFila,
        servicos_config: config.servicosConfig
      })
      .eq('id', barberId)
      .select()
      .single();

    if (error) throw error;
    return operations.getProfile(barberId);
  },

  updateQueueStatus: async (barberId, status) => {
    const { data, error } = await supabase
      .from('usuarios')
      .update({ status_fila: status })
      .eq('id', barberId)
      .select('status_fila')
      .single();

    if (error) throw error;
    return data.status_fila;
  },

  getBarbersInShop: async (barberId) => {
    const { data, error } = await supabase.rpc('public_shop_barbers', { p_barber: barberId });
    if (error) throw error;
    return data || [];
  },

  getQueueForBarber: async (barberId) => {
    const [start, end] = localDayBounds();
    const { data, error } = await supabase
      .from('agendamentos')
      .select('*, clientes(*)')
      .eq('barber_id', barberId)
      .in('status', ['Pendente', 'Confirmado'])
      .gte('data_hora', start)
      .lt('data_hora', end)
      .order('data_hora', { ascending: true })
      .order('id', { ascending: true });

    if (error) throw error;
    return (data || []).map(mapAgendamento);
  }
};

export const db = instrumentOperations(operations);
