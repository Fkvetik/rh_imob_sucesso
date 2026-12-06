// Simulador mínimo das APIs chrome.* para ver o popup fora da extensão.
(function(){
  const cen = new URLSearchParams(location.search).get('s') || 'enviando';
  const agora = Date.now();
  const sch = { hourStart:'08:40', hourEnd:'18:10', lunchStart:'12:10', lunchEnd:'13:20' };
  const falhas = [
    { row:1, phone:'5515981274949', name:'DANIELA ORFALE DANDREAU', tipo:'sem_whatsapp', isInvalid:true, reason:'Número sem WhatsApp', ts:agora-3600e3 },
    { row:2, phone:'5515996180435', name:'EDSON GOMES LUIZ', tipo:'erro', reason:'A conversa não abriu em 40s (WhatsApp lento)', message:'oi', ts:agora-7200e3 }
  ];
  const base = { ok:true, sent:7, failed:2, remaining:47, schedule:sch, duvidosos:[], falhas, statusPendentes:0 };
  const estados = {
    enviando:     { running:true,  paused:false, pauseReason:null, nextSendAt:agora+14*60e3 },
    almoco:       { running:true,  paused:true,  pauseReason:'almoco', nextSendAt:agora+38*60e3 },
    fora:         { running:true,  paused:true,  pauseReason:'fora_horario', nextSendAt:agora+9*3600e3 },
    desconectado: { running:true,  paused:true,  pauseReason:'whatsapp_desconectado' },
    erros:        { running:false, paused:true,  pauseReason:'erros_seguidos' },
    pausado:      { running:false, paused:true,  pauseReason:'manual' },
    parado:       { running:false, paused:false, pauseReason:null, remaining:0, sent:0, falhas:[] }
  };
  const state = Object.assign({}, base, estados[cen] || estados.enviando);
  const noop = () => {};
  window.chrome = {
    runtime: {
      lastError: null,
      getManifest: () => ({ version:'3.9.49' }),
      getURL: (p) => p,
      onMessage: { addListener: noop },
      sendMessage: (msg, cb) => {
        const t = msg && msg.type;
        let r = { ok:true };
        if (t === 'GET_SEND_STATE') r = state;
        if (t === 'CHECK_SOU_ADMIN') r = { ok:true, admin:false };
        if (t === 'LIST_LEADS'){ window.__leads = window.__leads || Array.from({length:40},(_,i)=>({row:i+1,NomeCompleto:"Contato "+(i+1),Telefone:"1199999"+String(i).padStart(4,"0"),Status:i%5?"PENDENTE":"ENVIADO",ProfissaoOuCargo:i%2?"Corretor":"Vendedor"})); r={ok:true,leads:window.__leads.slice()}; }
        if (t === 'DELETE_LEAD'){ window.__leads = window.__leads.filter(l=>l.row!==msg.row); window.__dels=(window.__dels||0)+1; }
        if (t === 'LIST_FILTROS' || t === 'GET_FILTROS') r = { ok:true, filtros:[] };
        if (cb) setTimeout(() => cb(r), 10);
        return Promise.resolve(r);
      }
    },
    storage: {
      sync: { get: (k, cb) => cb({ session:{ usuario:'eriany', nome_operador:'Eriany · Yees', token:'x' }, filtros:[] }), set: (o, cb) => cb && cb() },
      local: { get: (k, cb) => cb({}), set: (o, cb) => cb && cb() }
    },
    tabs: { query: (q, cb) => cb(cen === 'semaba' ? [] : [{ id:1 }]), create: noop, update: noop }
  };
})();
