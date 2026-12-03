// GET /api/health-check — verificador automático da saúde do sistema.
// Testa os pontos CRÍTICOS e, se algo falhar, avisa a RH IMOB por e-mail.
// Roda sozinho 1x/dia pelo Vercel Cron (ver "crons" no vercel.json) — assim
// um problema (como o e-mail de leads que quebrou) é DESCOBERTO pelo sistema,
// não por acaso.
//
// Sempre devolve um JSON com cada checagem (ok/erro) — sem expor segredos.
// Só dispara e-mail de alerta quando: há falha E a chamada veio do Cron do
// Vercel (header x-vercel-cron) ou com ?token=<LEADS_ADMIN_TOKEN>. Isso evita
// que visitas aleatórias na URL gerem e-mail à toa.

const NT_URL = 'https://pufxvskozfdvfscqnays.supabase.co';      // vagas + leads
const NT_KEY = 'sb_publishable_hYJDyj6C0f2uBZF__t35Yw_E1S9SIEj';
const COLETOR_URL = 'https://lrejfhsomfxyaoshmpzz.supabase.co'; // contatos do site
const COLETOR_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxyZWpmaHNvbWZ4eWFvc2htcHp6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYxMTQxNzIsImV4cCI6MjEwMTY5MDE3Mn0.FfdMC8jJaWGTUxDVIh5TVcXrRBIWAaMXX6HZNLIQ28Y';

function send(res, status, obj) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).send(JSON.stringify(obj, null, 2));
}
function esc(v) { return String(v == null ? '' : v).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

async function checar(nome, fn) {
  try { const d = await fn(); return { nome, ok: true, detalhe: d || 'ok' }; }
  catch (e) { return { nome, ok: false, detalhe: String(e && e.message || e).slice(0, 180) }; }
}
function withTimeout(ms) { return (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) ? AbortSignal.timeout(ms) : undefined; }

export default async function handler(req, res) {
  const checks = [];

  // 1) Banco de Vagas/Leads (NT) acessível
  checks.push(await checar('Banco de Vagas e Leads (Supabase NT)', async () => {
    const r = await fetch(`${NT_URL}/rest/v1/site_vagas_publicas?select=vaga_id&limit=1`, {
      headers: { apikey: NT_KEY, Authorization: `Bearer ${NT_KEY}` }, signal: withTimeout(6000)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return 'respondendo';
  }));

  // 2) Config de contatos (Coletor) — o número de WhatsApp dos leads sai daqui
  checks.push(await checar('Contatos do site (Supabase Coletor)', async () => {
    const r = await fetch(`${COLETOR_URL}/rest/v1/rpc/rpc_site_config`, {
      method: 'POST', headers: { apikey: COLETOR_ANON, Authorization: `Bearer ${COLETOR_ANON}`, 'Content-Type': 'application/json' },
      body: '{}', signal: withTimeout(6000)
    });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || d.ok !== true) throw new Error('RPC não respondeu ok');
    return 'ok';
  }));

  // 3) Aviso de leads por e-mail (Resend) — o que quebrou e você só viu por acaso.
  // A chave de ENVIO não pode listar/validar via API (precisa de full access), e
  // mandar e-mail de teste todo dia seria spam. Então aqui confere se está
  // configurada e com formato válido; o envio real é exercitado a cada lead.
  checks.push(await checar('Aviso de leads por e-mail (Resend)', async () => {
    const k = process.env.RESEND_API_KEY || '';
    if (!k) throw new Error('RESEND_API_KEY não configurada na Vercel');
    if (!/^re_[A-Za-z0-9_]{10,}$/.test(k.trim())) throw new Error('RESEND_API_KEY com formato inesperado (confira se não há espaços/aspas)');
    if (!process.env.LEAD_NOTIFY_EMAIL) throw new Error('LEAD_NOTIFY_EMAIL não configurada (destino do aviso)');
    return 'configurada';
  }));

  // 3b) Fila de e-mail (Novos Talentos) — enviada pelo email-cron via Gmail do
  // operador. Mostra falhas recentes (motivo) e acúmulo de pendentes vencidos.
  checks.push(await checar('Envio de e-mail (fila Novos Talentos)', async () => {
    const KEY = process.env.COLETOR_SERVICE_KEY;
    if (!KEY) throw new Error('COLETOR_SERVICE_KEY ausente');
    const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
    const agora = new Date().toISOString();
    const h24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    // pendentes já vencidos (deveriam ter saído)
    const rp = await fetch(`${COLETOR_URL}/rest/v1/email_fila?status=eq.pendente&enviar_apos=lte.${encodeURIComponent(agora)}&select=id`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' }, signal: withTimeout(7000) });
    const vencidos = Number((rp.headers.get('content-range') || '').split('/')[1] || 0);
    // enviados nas últimas 24h (prova de que os disparos estão acontecendo)
    const re = await fetch(`${COLETOR_URL}/rest/v1/email_fila?status=eq.enviado&enviado_em=gte.${encodeURIComponent(h24)}&select=id`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' }, signal: withTimeout(7000) });
    const enviados24 = Number((re.headers.get('content-range') || '').split('/')[1] || 0);
    // falhas RECENTES (24h) — resto antigo não dispara alerta.
    // falha não grava enviado_em; usa enviar_apos (gravado ao enfileirar/retentar) como recência.
    const rf = await fetch(`${COLETOR_URL}/rest/v1/email_fila?status=eq.falha&enviar_apos=gte.${encodeURIComponent(h24)}&select=motivo,login&order=id.desc&limit=20`, { headers: H, signal: withTimeout(7000) });
    let fal = await rf.json().catch(() => []);
    if (!Array.isArray(fal)) fal = [];
    const motivos = [...new Set(fal.map(f => (f.motivo || '').trim()).filter(Boolean))].slice(0, 3).join(' | ');
    if (fal.length) {
      // Diagnóstico: quais logins estão falhando e, para cada um, o estado da conexão do Gmail.
      // Mostra só booleanos/e-mail — nunca o refresh token.
      const logins = [...new Set(fal.map(f => (f.login || '').trim()).filter(Boolean))].slice(0, 6);
      let diag = '';
      if (logins.length) {
        const estadoDe = (u) => {
          const temRefresh = !!(u.gmail_refresh_token && String(u.gmail_refresh_token).length > 10);
          return `gmail=${temRefresh ? 'conectado' : 'SEM conexão'}, acesso=${u.email_acesso ? 'ok' : 'DESLIGADO'}${u.gmail_email ? ' (' + u.gmail_email + ')' : ''}`;
        };
        const partes = [];
        for (const l of logins) {
          try {
            // 1) match EXATO (igual ao que o cron usa)
            const re1 = await fetch(`${COLETOR_URL}/rest/v1/usuarios?login=eq.${encodeURIComponent(l)}&select=login,gmail_email,email_acesso,gmail_refresh_token&limit=1`, { headers: H, signal: withTimeout(6000) });
            const ex = await re1.json().catch(() => []);
            if (Array.isArray(ex) && ex.length) { partes.push(`${l}: ${estadoDe(ex[0])}`); continue; }
            // 2) sem match exato — procura variantes (maiúscula/espaço/acento)
            const re2 = await fetch(`${COLETOR_URL}/rest/v1/usuarios?login=ilike.*${encodeURIComponent(l.trim())}*&select=login,email_acesso,gmail_refresh_token&limit=3`, { headers: H, signal: withTimeout(6000) });
            const vr = await re2.json().catch(() => []);
            if (Array.isArray(vr) && vr.length) {
              partes.push(`"${l}" sem match exato; parecido no banco: ${vr.map(u => `"${u.login}" (${estadoDe(u)})`).join(', ')}`);
            } else {
              partes.push(`"${l}": nenhum usuário com esse login (conta removida/renomeada?)`);
            }
          } catch (_) { partes.push(`${l}: (falha ao consultar)`); }
        }
        if (partes.length) diag = ' · ' + partes.join(' | ');
      }
      throw new Error('Falhas recentes (24h): ' + (motivos || '(sem motivo)') + ` · enviados 24h: ${enviados24}` + diag);
    }
    if (vencidos > 50) throw new Error(vencidos + ' pendentes vencidos acumulados — o cron pode não estar enviando');
    return `enviados 24h: ${enviados24}` + (vencidos ? ` · ${vencidos} na fila` : ' · fila vazia') + ' · sem falhas recentes';
  }));

  // 4) Chaves de servidor das vagas (admin/edição/notificação dependem delas)
  checks.push(await checar('Chaves de servidor (vagas/admin)', async () => {
    const faltando = ['SUPABASE_SERVICE_KEY', 'LEADS_ADMIN_TOKEN'].filter(k => !process.env[k]);
    if (faltando.length) throw new Error('Faltam na Vercel: ' + faltando.join(', '));
    return 'configuradas';
  }));

  const falhas = checks.filter(c => !c.ok);
  const saude = falhas.length === 0;

  // Dispara alerta por e-mail só quando há falha e a chamada é confiável
  // (Cron do Vercel ou token do admin). Best-effort.
  const doCron = !!(req.headers && (req.headers['x-vercel-cron'] || req.headers['X-Vercel-Cron']));
  const token = (req.query && req.query.token) || '';
  const autorizadoAlerta = doCron || (process.env.LEADS_ADMIN_TOKEN && token === process.env.LEADS_ADMIN_TOKEN);
  let alertaEnviado = false;

  if (!saude && autorizadoAlerta && process.env.RESEND_API_KEY) {
    const PARA = process.env.LEAD_NOTIFY_EMAIL || 'contato@rhimob.com.br';
    const DE = process.env.LEAD_NOTIFY_FROM || 'RH IMOB Monitor <onboarding@resend.dev>';
    const linhas = checks.map(c => `<tr><td style="padding:5px 10px">${c.ok ? '✅' : '❌'}</td><td style="padding:5px 10px"><b>${esc(c.nome)}</b><br><span style="color:#6f6283;font-size:12px">${esc(c.detalhe)}</span></td></tr>`).join('');
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto">
      <div style="background:#7a0000;color:#fff;padding:16px 20px;border-radius:12px 12px 0 0">
        <div style="font-size:12px;letter-spacing:.08em;font-weight:800">⚠️ ALERTA DO MONITOR RH IMOB</div>
        <div style="font-size:18px;font-weight:900;margin-top:4px">${falhas.length} item(ns) com problema</div>
      </div>
      <div style="border:1px solid #eee;border-top:none;border-radius:0 0 12px 12px;padding:12px 16px">
        <table style="width:100%;border-collapse:collapse;font-size:14px">${linhas}</table>
        <p style="color:#8c809d;font-size:12px;margin-top:12px">Verificação automática diária · https://www.rhimob.com.br/api/health-check</p>
      </div></div>`;
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: DE, to: [PARA], subject: `⚠️ RH IMOB: ${falhas.length} problema(s) detectado(s) no sistema`, html })
      });
      alertaEnviado = true;
    } catch (_) {}
  }

  return send(res, saude ? 200 : 503, { saude: saude ? 'ok' : 'com_falhas', falhas: falhas.length, alertaEnviado, checks, em: new Date().toISOString() });
}
