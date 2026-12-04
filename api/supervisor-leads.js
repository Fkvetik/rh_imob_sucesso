// GET /api/supervisor-leads — Agente Supervisor de Follow-up (Fase 1).
// Roda 1x/dia pelo Vercel Cron (ver "crons" no vercel.json). Lê os leads de
// EMPRESA (B2B) das últimas 48h no site_leads (NT), cruza com o status de
// atendimento (site_lead_status) e manda um RESUMO por e-mail (Resend) com os
// que ainda estão PENDENTES — pra nenhum lead esfriar sem atenção.
//
// Só lê e avisa. Não fala com o lead, não muda nada. PII fica no servidor.
//
// Auth: cabeçalho x-vercel-cron (Cron da Vercel) OU ?token=<LEADS_ADMIN_TOKEN>.
// Env (Vercel): SUPABASE_SERVICE_KEY (NT), RESEND_API_KEY, LEAD_NOTIFY_EMAIL,
//   LEAD_NOTIFY_FROM (opcional), LEADS_ADMIN_TOKEN (pra teste manual).

const SB_URL = 'https://pufxvskozfdvfscqnays.supabase.co';

function esc(v) { return String(v == null ? '' : v).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
function s(v, max) { const t = (v == null ? '' : String(v)).trim(); return t ? t.slice(0, max || 300) : ''; }
function send(res, status, obj) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).send(JSON.stringify(obj));
}
function urgente(u) { return /imediat|15 dias/i.test(String(u || '')); }
function pediuReuniao(m) { return /reuni[aã]o/i.test(String(m || '')); }

export default async function handler(req, res) {
  // auth
  const ehCron = !!req.headers['x-vercel-cron'];
  const token = req.query.token || '';
  const ADMIN = process.env.LEADS_ADMIN_TOKEN;
  if (!ehCron && !(ADMIN && token === ADMIN)) {
    return send(res, 401, { ok: false, error: 'não autorizado' });
  }

  const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
  if (!SERVICE_KEY) return send(res, 500, { ok: false, error: 'Falta SUPABASE_SERVICE_KEY no Vercel.' });
  const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

  const agora = Date.now();
  const h48 = new Date(agora - 48 * 3600 * 1000).toISOString();
  const h24ms = agora - 24 * 3600 * 1000;

  // 1) leads das últimas 48h
  const COLS = 'session_id,created_at,enviou_whatsapp,nome,whatsapp,empresa,cidade,cargo_vaga,quantidade,urgencia,mensagem,origem,tipo';
  let rows = [];
  try {
    const r = await fetch(`${SB_URL}/rest/v1/site_leads?select=${COLS}&created_at=gte.${encodeURIComponent(h48)}&order=created_at.desc&limit=1000`, { headers: H });
    rows = r.ok ? await r.json() : [];
    if (!Array.isArray(rows)) rows = [];
  } catch (e) { return send(res, 502, { ok: false, error: 'falha ao ler leads' }); }

  // 2) deduplica por session_id (prefixo antes do "#"), igual ao /api/leads
  const CAMPOS = ['nome', 'whatsapp', 'empresa', 'cidade', 'cargo_vaga', 'quantidade', 'urgencia', 'mensagem', 'origem', 'tipo'];
  const porSessao = new Map();
  for (const row of rows) {
    const sid = row.session_id ? String(row.session_id).split('#')[0] : null;
    if (!sid) continue;
    let acc = porSessao.get(sid);
    if (!acc) { acc = { session_id: sid, created_at: row.created_at, enviou_whatsapp: false }; CAMPOS.forEach(c => acc[c] = null); porSessao.set(sid, acc); }
    CAMPOS.forEach(c => { if (!acc[c] && row[c]) acc[c] = row[c]; });
    if (row.enviou_whatsapp) acc.enviou_whatsapp = true;
    if (row.created_at < acc.created_at) acc.created_at = row.created_at;
  }
  let leads = [...porSessao.values()].filter(l => l.tipo === 'empresa');

  // 3) status de atendimento
  try {
    const rs = await fetch(`${SB_URL}/rest/v1/site_lead_status?select=session_id,status&limit=5000`, { headers: H });
    const st = rs.ok ? await rs.json() : [];
    const map = {};
    (Array.isArray(st) ? st : []).forEach(x => { map[x.session_id] = x.status; });
    leads.forEach(l => { l.status = map[l.session_id] || 'pendente'; });
  } catch (_) { leads.forEach(l => { l.status = 'pendente'; }); }

  // 4) métricas
  const empresa24 = leads.filter(l => new Date(l.created_at).getTime() >= h24ms).length;
  const empresa48 = leads.length;
  const pendentes = leads.filter(l => l.status !== 'atendido')
    .sort((a, b) => (urgente(b.urgencia) - urgente(a.urgencia)) || String(b.created_at).localeCompare(String(a.created_at)));
  const nUrg = pendentes.filter(l => urgente(l.urgencia)).length;
  const nReu = pendentes.filter(l => pediuReuniao(l.mensagem)).length;

  // 5) e-mail
  const KEY = process.env.RESEND_API_KEY;
  const PARA = process.env.LEAD_NOTIFY_EMAIL || 'contato@rhimob.com.br';
  const DE = process.env.LEAD_NOTIFY_FROM || 'RH IMOB Supervisor <onboarding@resend.dev>';
  const resumo = { empresa24, empresa48, pendentes: pendentes.length, urgentes: nUrg, reunioes: nReu };
  if (!KEY) return send(res, 200, { ok: false, skipped: true, motivo: 'RESEND_API_KEY ausente', resumo });

  const dataBR = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const fmtData = (d) => { try { return new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } }
  const waLink = (l) => { const d = String(l.whatsapp || '').replace(/\D/g, ''); if (!d) return ''; const num = d.length <= 11 ? '55' + d : d; return `https://api.whatsapp.com/send?phone=${num}&text=${encodeURIComponent('Olá ' + (l.nome ? String(l.nome).split(' ')[0] : '') + '! Aqui é a Mariana, da RH IMOB. Recebi seu contato pelo site e queria te ajudar com a sua contratação.')}`; };

  const linhaLead = (l) => `<tr>
    <td style="padding:10px 12px;border-top:1px solid #eee">
      <div style="font-weight:800;color:#2b124d">${esc(s(l.nome, 80) || '(sem nome)')}${urgente(l.urgencia) ? ' <span style="background:#ffe3cc;color:#c2410c;font-size:11px;font-weight:800;padding:2px 7px;border-radius:20px">URGENTE</span>' : ''}${pediuReuniao(l.mensagem) ? ' <span style="background:#e7ddff;color:#5b21b6;font-size:11px;font-weight:800;padding:2px 7px;border-radius:20px">PEDIU REUNIÃO</span>' : ''}</div>
      <div style="font-size:13px;color:#6f6283;margin-top:2px">${[s(l.empresa, 60), s(l.cidade, 50), s(l.cargo_vaga, 60)].filter(Boolean).map(esc).join(' · ')}</div>
      <div style="font-size:12px;color:#8c809d;margin-top:2px">${esc(fmtData(l.created_at))}${l.urgencia ? ' · ' + esc(s(l.urgencia, 40)) : ''}${l.origem ? ' · ' + esc(s(l.origem, 60)) : ''}</div>
    </td>
    <td style="padding:10px 12px;border-top:1px solid #eee;text-align:right;white-space:nowrap">
      ${waLink(l) ? `<a href="${waLink(l)}" style="background:#25d366;color:#fff;font-weight:800;text-decoration:none;padding:9px 14px;border-radius:9px;font-size:13px">WhatsApp</a>` : '<span style="color:#991b1b;font-size:12px">sem telefone</span>'}
    </td></tr>`;

  const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto">
    <div style="background:#2b124d;color:#fff;padding:18px 20px;border-radius:12px 12px 0 0">
      <div style="font-size:12px;letter-spacing:.08em;color:#ff7a1a;font-weight:800">RESUMO DIÁRIO DE LEADS · ${esc(dataBR)}</div>
      <div style="font-size:22px;font-weight:900;margin-top:6px">${pendentes.length} lead(s) pendente(s) de atendimento</div>
    </div>
    <div style="border:1px solid #e8e0ff;border-top:none;padding:16px 20px">
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px">
        <span style="background:#f3eeff;border-radius:10px;padding:8px 12px;font-size:13px;color:#2b124d"><b>${empresa24}</b> novos em 24h</span>
        <span style="background:#f3eeff;border-radius:10px;padding:8px 12px;font-size:13px;color:#2b124d"><b>${empresa48}</b> em 48h</span>
        <span style="background:#ffe3cc;border-radius:10px;padding:8px 12px;font-size:13px;color:#c2410c"><b>${nUrg}</b> urgentes</span>
        <span style="background:#e7ddff;border-radius:10px;padding:8px 12px;font-size:13px;color:#5b21b6"><b>${nReu}</b> pediram reunião</span>
      </div>
      ${pendentes.length
      ? `<table style="width:100%;border-collapse:collapse;margin-top:8px">${pendentes.slice(0, 40).map(linhaLead).join('')}</table>
         ${pendentes.length > 40 ? `<p style="color:#8c809d;font-size:12px">+ ${pendentes.length - 40} outros no painel.</p>` : ''}`
      : `<p style="color:#1fb978;font-weight:700;font-size:15px;margin:12px 0">✓ Nenhum lead de empresa pendente nas últimas 48h. Tudo em dia!</p>`}
      <p style="color:#8c809d;font-size:12px;margin-top:16px">Painel completo: https://www.rhimob.com.br/painel · marque como "Atendido" os que já tratou pra sair deste resumo.</p>
    </div>
  </div>`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: DE, to: [PARA], reply_to: PARA,
        subject: `📋 RH IMOB · ${pendentes.length} lead(s) pendente(s)${nUrg ? ' · ' + nUrg + ' urgente(s)' : ''} — ${dataBR}`,
        html
      })
    });
    if (!r.ok) { const t = await r.text().catch(() => ''); return send(res, 502, { ok: false, error: 'Resend ' + r.status, detalhe: t.slice(0, 300), resumo }); }
    return send(res, 200, { ok: true, resumo });
  } catch (e) {
    return send(res, 500, { ok: false, error: String(e && e.message || e), resumo });
  }
}
