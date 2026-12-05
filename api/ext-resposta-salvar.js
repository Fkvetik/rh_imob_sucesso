// Salva a config do motor de resposta automatizada do operador (Fase 2).
// POST { token, modo, confianca, intencoes } -> { ok }
// Gated por token + resposta_auto_acesso (RPC rpc_resposta_auto_salvar no COLETOR).

import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const b = await lerCorpo(req);
  const token = String(b.token || '').trim();
  const modo = (b.modo === 'auto' || b.modo === 'sugerir') ? b.modo : null;
  const confianca = (b.confianca === undefined || b.confianca === null) ? null : parseInt(b.confianca, 10);
  const intencoes = Array.isArray(b.intencoes) ? b.intencoes : null;
  const horarios = (b.horarios === undefined || b.horarios === null) ? null : String(b.horarios);
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/rpc_resposta_auto_salvar`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_modo: modo, p_confianca: confianca, p_intencoes: intencoes, p_horarios: horarios })
    });
    const d = await r.json().catch(() => null);
    if (!d || d.ok !== true) return send(res, 400, { ok: false, error: (d && d.error) || 'Não foi possível salvar.' });
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha ao salvar a config.' });
  }
}
