-- =====================================================================
-- AGEND_1 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- Controle da entrevista presencial no painel de agendamentos.
--
--  1) Nova etapa no Kanban: "Presencial agendado", logo depois de "Realizado".
--     (A primeira entrevista é online; quem passa por ela e marca a
--      presencial vai para esta coluna, com a data da presencial.)
--  2) Nova consulta com o CAMINHO de cada agendamento: todas as etapas por
--     onde ele já passou, tiradas do histórico que o painel já grava a cada
--     mudança. Assim quem agendou presencial continua contando como
--     "agendou presencial" mesmo depois de virar Contratado ou Desistiu.
--
-- Não altera nenhuma função existente nem apaga nada.
-- =====================================================================

-- 1) Coluna nova, posicionada logo depois de "Realizado"
do $$
declare v_ord int;
begin
  if not exists (select 1 from kanban_colunas where id = 'PRESENCIAL') then
    select ordem into v_ord from kanban_colunas where id = 'REALIZADO';
    v_ord := coalesce(v_ord, 3);
    update kanban_colunas set ordem = ordem + 1 where ordem > v_ord;
    insert into kanban_colunas (id, label, cor, ordem)
    values ('PRESENCIAL', '🏢 Presencial agendado', '#0e7490', v_ord + 1);
  end if;
end $$;

-- 2) Caminho de cada agendamento (mesma regra de empresa do resto do painel)
CREATE OR REPLACE FUNCTION public.rpc_admin_jornada_agendamentos(p_admin_password text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_conta text;
begin
  if not _admin_password_ok(p_admin_password) then
    return jsonb_build_object('ok', false, 'error', 'Senha de admin incorreta');
  end if;
  v_conta := _admin_conta_plataforma(p_admin_password);

  return jsonb_build_object('ok', true, 'itens', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id,
      'etapas', (
        select coalesce(jsonb_agg(distinct h.status_novo), '[]'::jsonb)
          from agendamento_historico h
         where h.agendamento_id = a.id and h.status_novo is not null
      ),
      'presencial_em', (
        select min(h.criado_em) from agendamento_historico h
         where h.agendamento_id = a.id and h.status_novo = 'PRESENCIAL'
      )
    )), '[]'::jsonb)
    from agendamentos a
    where (v_conta is null or a.login in (select login from usuarios where conta_id_plataforma = v_conta))
  ));
end;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_admin_jornada_agendamentos(text) TO anon, authenticated;

-- Conferência: colunas do Kanban na ordem, e quantas mudanças o histórico já guarda
select id, label, ordem,
       (select count(*) from agendamentos a where a.status = c.id) as cartoes_agora,
       (select count(*) from agendamento_historico h where h.status_novo = c.id) as vezes_no_historico
  from kanban_colunas c
 order by ordem;
