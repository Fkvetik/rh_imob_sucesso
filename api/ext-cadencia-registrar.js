// Registra que um TOQUE de follow-up foi enviado (avança cadencia_etapa).
// Chamado pela extensão depois que o motor de disparo confirma o envio do toque.
// POST { token, id } -> { ok, etapa, concluida }
import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const body = await lerCorpo(req);
  const token = String(body.token || '').trim();
  const id = Number(body.id);
  if (!id) return send(res, 400, { ok: false, error: 'id ausente.' });
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/rpc_followup_registrar`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_id: id })
    });
    const d = await r.json().catch(() => null);
    if (!d || d.ok !== true) return send(res, 401, { ok: false, error: (d && d.error) || 'Sessão inválida.' });
    return send(res, 200, d);
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha ao registrar o follow-up.' });
  }
}
