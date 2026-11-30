// POST /api/notificar-lead — avisa a RH IMOB por e-mail quando entra um lead de
// CONTRATAÇÃO (empresa quer contratar), pra não depender da pessoa apertar
// "enviar" no WhatsApp. Chamado pelo formulário de empresa (script.js) na hora
// que o lead é salvo.
//
// Usa o Resend (https://resend.com) — grátis até 3.000 e-mails/mês. Precisa de:
//   - RESEND_API_KEY   (chave da conta Resend, na Vercel)
//   - LEAD_NOTIFY_EMAIL (pra quem avisar; default contato@rhimob.com.br)
//   - LEAD_NOTIFY_FROM  (remetente verificado no Resend; default usa o de teste)
// Sem a chave, responde ok:false/skipped (não quebra nada no site).

function send(res, status, obj) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).send(JSON.stringify(obj));
}
function s(v, max) { const t = (v == null ? '' : String(v)).trim(); return t ? t.slice(0, max || 300) : ''; }
function esc(v) { return String(v == null ? '' : v).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST' });

  const KEY = process.env.RESEND_API_KEY;
  const PARA = process.env.LEAD_NOTIFY_EMAIL || 'contato@rhimob.com.br';
  const DE = process.env.LEAD_NOTIFY_FROM || 'RH IMOB Leads <onboarding@resend.dev>';
  if (!KEY) return send(res, 200, { ok: false, skipped: true, motivo: 'RESEND_API_KEY ausente' });

  let b = {};
  try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch (_) {}

  const nome = s(b.nome, 120) || '(sem nome)';
  const tel = s(b.whatsapp, 40);
  const telDig = tel.replace(/\D/g, '');
  const linha = (rot, val) => val ? `<tr><td style="padding:4px 10px;color:#6f6283;font-weight:700">${rot}</td><td style="padding:4px 10px">${esc(val)}</td></tr>` : '';
  const waLink = telDig ? `https://api.whatsapp.com/send?phone=${telDig.length <= 11 ? '55' + telDig : telDig}&text=${encodeURIComponent('Olá ' + nome + '! Aqui é da RH IMOB, recebi seu contato pelo site. Podemos falar sobre a sua necessidade de contratação?')}` : '';

  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto">
    <div style="background:#2b124d;color:#fff;padding:18px 20px;border-radius:12px 12px 0 0">
      <div style="font-size:12px;letter-spacing:.08em;color:#ff7a1a;font-weight:800">NOVO LEAD DE CONTRATAÇÃO</div>
      <div style="font-size:20px;font-weight:900;margin-top:4px">${esc(nome)}</div>
    </div>
    <div style="border:1px solid #e8e0ff;border-top:none;border-radius:0 0 12px 12px;padding:16px 20px">
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${linha('WhatsApp', tel)}
        ${linha('Empresa', s(b.empresa, 120))}
        ${linha('Cidade', s(b.cidade, 120))}
        ${linha('Cargo', s(b.cargo || b.cargoVaga, 160))}
        ${linha('Quantidade', s(b.quantidade, 40))}
        ${linha('Urgência', s(b.urgencia, 60))}
        ${linha('Mensagem', s(b.mensagem, 500))}
        ${linha('Origem', s(b.origem, 160))}
      </table>
      ${waLink ? `<a href="${waLink}" style="display:inline-block;margin-top:16px;background:#25d366;color:#fff;font-weight:800;text-decoration:none;padding:12px 20px;border-radius:10px">💬 Falar com ${esc(nome)} no WhatsApp</a>` : '<p style="color:#991b1b;font-size:13px;margin-top:12px">⚠️ Lead sem telefone.</p>'}
      <p style="color:#8c809d;font-size:12px;margin-top:16px">Veja todos os leads no painel: https://www.rhimob.com.br/painel</p>
    </div>
  </div>`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: DE,
        to: [PARA],
        subject: `🔥 Novo lead de contratação: ${nome}${tel ? ' · ' + tel : ''}`,
        html,
        reply_to: PARA
      })
    });
    if (!r.ok) { const t = await r.text().catch(() => ''); return send(res, 502, { ok: false, error: 'Resend ' + r.status, detalhe: t.slice(0, 300) }); }
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 500, { ok: false, error: String(e && e.message || e) });
  }
}
