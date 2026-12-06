-- =====================================================================
-- AGEND_2 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- "Responsável por atender na entrevista" passa a ser gravado.
--
-- Até aqui, o nome digitado nesse campo da bolha só entrava no texto das
-- mensagens; não ia para o banco. Por isso o quadro "Entrevistas por
-- entrevistador" do painel só contava os cartões preenchidos à mão lá.
--
--  1) Nova função: a bolha grava o responsável logo depois de agendar
--     (só no agendamento do próprio operador).
--  2) Preenche os agendamentos antigos que estão sem responsável com o nome
--     do operador que agendou — era o valor que vinha sugerido no campo.
--
-- Não altera nenhuma função existente.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.rpc_definir_entrevistador(p_token text, p_id bigint, p_entrevistador text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
declare v_login text;
begin
  v_login := _login_por_token(p_token);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida');
  end if;
  update agendamentos
     set entrevistador = nullif(trim(coalesce(p_entrevistador, '')), '')
   where id = p_id and login = v_login;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Agendamento não encontrado');
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_definir_entrevistador(text, bigint, text) TO anon, authenticated;

-- Agendamentos antigos sem responsável: assume o operador que agendou.
update agendamentos
   set entrevistador = nome_operador
 where coalesce(trim(entrevistador), '') = ''
   and coalesce(trim(nome_operador), '') <> '';

-- Conferência: quantos agendamentos por responsável (a soma deve dar o total)
select coalesce(nullif(trim(entrevistador), ''), '(sem responsável)') as responsavel, count(*) as agendamentos
  from agendamentos
 group by 1
 order by 2 desc;
