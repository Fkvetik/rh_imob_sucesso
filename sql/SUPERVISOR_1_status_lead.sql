-- =====================================================================
-- SUPERVISOR_1 — Status de atendimento do lead. Projeto NT (pufxvskozfdvfscqnays).
-- RODAR NO SUPABASE DO NOVOS TALENTOS (pufxvskozfdvfscqnays), onde está site_leads.
--
-- Guarda se um lead já foi atendido, pra o painel marcar e o relatório diário
-- (api/supervisor-leads.js) saber quem ainda está PENDENTE. Chaveado pelo
-- session_id (o prefixo antes do "#", igual à deduplicação do /api/leads).
-- Acesso só pela chave de serviço (server-side); RLS ligado sem política.
-- =====================================================================
begin;

create table if not exists public.site_lead_status (
  session_id    text primary key,
  status        text not null default 'pendente',  -- pendente | atendido
  atualizado_em timestamptz not null default now(),
  por           text
);

alter table public.site_lead_status enable row level security;
-- sem policy: só a service_role (servidor) lê/escreve. Nenhum acesso anon.

commit;
notify pgrst, 'reload schema';
