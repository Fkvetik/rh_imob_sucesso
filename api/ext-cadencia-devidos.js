// Lista os follow-ups DEVIDOS do operador (forward-only, dentro do horário).
// Só leitura — não envia nada. O envio é a extensão (motor de disparo).
// POST { token, limite? } -> { ok, devidos:[{id,telefone,nome,cidade,etapa,toque,texto}], inativa?, fora_horario?, sem_inicio? }
import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const body = await lerCorpo(req);
  const token = String(body.token || '').trim();
  const limite = Number(body.limite) || 20;
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/rpc_followups_devidos`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_limite: limite })
    });
    const d = await r.json().catch(() => null);
    if (!d || d.ok !== true) return send(res, 401, { ok: false, error: (d && d.error) || 'Sessão inválida.' });
    return send(res, 200, d);
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha ao consultar os follow-ups.' });
  }
}
