-- SEG_3 — PARTE B — rodar no projeto Site novos talentos (pufxvskozfdvfscqnays)
-- Fecha a entrada de talentos pela chave pública. Daqui em diante talento só entra
-- pelo servidor do site ou pelo Apps Script de enriquecimento (com a chave de serviço).
-- TEM VOLTA: para reabrir, rode  grant execute on function public.nt_rpc_ingest_talento(jsonb) to anon, authenticated;
revoke execute on function public.nt_rpc_ingest_talento(jsonb) from public, anon, authenticated;

-- Conferência: deve listar só postgres e service_role (sem anon nem authenticated)
select grantee, privilege_type from information_schema.routine_privileges
 where routine_schema = 'public' and routine_name = 'nt_rpc_ingest_talento' order by grantee;
