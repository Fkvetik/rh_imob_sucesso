// Lista as "frases da bolha" (respostas rápidas) do operador, pra a tela
// /resposta-auto deixar ESCOLHER uma por referência em cada etapa do funil.
// POST { token } -> { ok, replies: [{ id, label, temAnexo, partes }] }
// Só leitura. O texto/anexo em si fica na extensão (mesma máquina); aqui só o
// id + rótulo pra montar o seletor.
import { cors, send, lerCorpo, COLETOR } from './_ext-comum.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Use POST.' });
  const b = await lerCorpo(req);
  const token = String(b.token || '').trim();
  try {
    const r = await fetch(`${COLETOR.url}/rest/v1/rpc/rpc_get_respostas_rapidas`, {
      method: 'POST',
      headers: { apikey: COLETOR.anon, Authorization: `Bearer ${COLETOR.anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token })
    });
    const d = await r.json().catch(() => null);
    if (!d) return send(res, 401, { ok: false, error: 'Sessão inválida.' });
    // A RPC devolve { ok, dados:{ v, ts, replies:[...] } } — as frases ficam em .dados.
    const dados = (d && d.dados) ? d.dados : d;
    const reps = Array.isArray(dados.replies) ? dados.replies
      : (Array.isArray(d.replies) ? d.replies : (Array.isArray(d) ? d : []));
    const replies = reps.map(x => ({
      id: x.id,
      label: x.label || x.titulo || '(sem título)',
      temAnexo: Array.isArray(x.imgs) ? x.imgs.some(Boolean) : false,
      partes: (x.parts && x.parts.length) ? x.parts.length : 1
    })).filter(x => x.id != null);
    return send(res, 200, { ok: true, replies });
  } catch (e) {
    return send(res, 502, { ok: false, error: 'Falha ao listar as frases da bolha.' });
  }
}
