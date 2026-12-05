// Etapa do funil automático de um lead (máquina de etapas do Auto).
// POST { token, id, etapa? } -> { ok, etapa }
//   - sem `etapa`  -> LÊ a etapa atual (rpc_auto_etapa_get)
//   - com `etapa`  -> GRAVA a etapa (rpc_auto_etapa_set)
// Gated por token de sessão (resolve login no COLETOR). Só lê/grava a etapa.
import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const b = await lerCorpo(req);
  const token = String(b.token || '').trim();
  const id = Number(b.id);
  if (!id) return send(res, 400, { ok: false, error: 'id ausente.' });
  const temEtapa = b.etapa !== undefined && b.etapa !== null;
  const temPerfil = b.perfil !== undefined && b.perfil !== null;
  const temHumano = b.humano !== undefined && b.humano !== null;
  let rpc, body;
  if (temHumano){ rpc = 'rpc_auto_humano_set'; body = { p_token: token, p_id: id, p_ligar: !!b.humano }; }
  else if (temPerfil){ rpc = 'rpc_auto_perfil_set'; body = { p_token: token, p_id: id, p_perfil: String(b.perfil) }; }
  else if (temEtapa){ rpc = 'rpc_auto_etapa_set'; body = { p_token: token, p_id: id, p_etapa: String(b.etapa) }; }
  else { rpc = 'rpc_auto_etapa_get'; body = { p_token: token, p_id: id }; }
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/${rpc}`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const d = await r.json().catch(() => null);
    if (!d || d.ok !== true) return send(res, 401, { ok: false, error: (d && d.error) || 'Sessão inválida.' });
    return send(res, 200, d);
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha na etapa do lead.' });
  }
}
