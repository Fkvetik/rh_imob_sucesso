// Fila "precisa humano": leads que a IA não resolveu e esperam o operador.
// POST { token } -> { ok, fila: [{ id, telefone, nome, etapa, perfil, desde }] }
import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const b = await lerCorpo(req);
  const token = String(b.token || '').trim();
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/rpc_auto_fila_humano`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token })
    });
    const d = await r.json().catch(() => null);
    if (!d || d.ok !== true) return send(res, 401, { ok: false, error: (d && d.error) || 'Sessão inválida.' });
    return send(res, 200, d);
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha ao ler a fila.' });
  }
}
