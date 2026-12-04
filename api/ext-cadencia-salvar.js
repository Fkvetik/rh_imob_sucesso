// Salva a config da cadência de follow-up do operador.
// POST { token, ativa, hora_ini, hora_fim, toques:[{dias,texto}] } -> { ok }
import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const b = await lerCorpo(req);
  const token = String(b.token || '').trim();
  const ativa = (typeof b.ativa === 'boolean') ? b.ativa : null;
  const hora_ini = (b.hora_ini === undefined || b.hora_ini === null) ? null : parseInt(b.hora_ini, 10);
  const hora_fim = (b.hora_fim === undefined || b.hora_fim === null) ? null : parseInt(b.hora_fim, 10);
  const toques = Array.isArray(b.toques) ? b.toques : null;
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/rpc_cadencia_salvar`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_ativa: ativa, p_hora_ini: hora_ini, p_hora_fim: hora_fim, p_toques: toques })
    });
    const d = await r.json().catch(() => null);
    if (!d || d.ok !== true) return send(res, 400, { ok: false, error: (d && d.error) || 'Não foi possível salvar.' });
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha ao salvar a cadência.' });
  }
}
