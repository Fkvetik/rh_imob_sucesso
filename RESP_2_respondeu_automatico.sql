-- =====================================================================
-- RESP_2 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- "Respondeu" automático: a bolha do WhatsApp chama esta função quando vê,
-- na conversa aberta de um lead da base, uma mensagem do lead seguida de uma
-- mensagem do operador. Só carimba a data da resposta — NÃO muda a etapa do
-- lead no Kanban. Chamar de novo para o mesmo lead não faz nada.
-- =====================================================================
create or replace function public.rpc_marcar_lead_respondeu(p_token text, p_id bigint)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare v_login text; v_rows int;
begin
  v_login := _login_por_token(p_token);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada, faça login novamente');
  end if;

  update leads set respondeu_em = now()
   where id = p_id and login = v_login and respondeu_em is null;
  get diagnostics v_rows = row_count;

  if v_rows > 0 then
    insert into lead_events(lead_id, login, tipo, detalhe)
    values (p_id, v_login, 'RESPONDEU', 'Detectado na conversa do WhatsApp');
  end if;

  return jsonb_build_object('ok', true, 'novo', v_rows > 0);
end;
$$;
grant execute on function public.rpc_marcar_lead_respondeu(text, bigint) to anon, authenticated;

select 'ok' as resultado;
