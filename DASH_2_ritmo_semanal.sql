-- =====================================================================
-- DASH_2 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- Ritmo da operação, semana a semana, para a Visão Geral de /agendamentos.
-- Conta as pessoas abordadas em cada semana desde a PRIMEIRA abordagem da
-- empresa (semana 1 = os 7 primeiros dias, semana 2 = os 7 seguintes...),
-- com o total da empresa e a parte de cada operador.
-- Segue a mesma regra do resto do painel: cada empresa só vê os próprios
-- operadores; o administrador geral vê tudo junto.
-- É uma função NOVA: não altera nenhuma das que já existem.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_ritmo_semanal(p_admin_password text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_conta text;
  v_ini   date;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not _admin_password_ok(p_admin_password) then
    return jsonb_build_object('ok', false, 'error', 'Senha de admin incorreta');
  end if;
  v_conta := _admin_conta_plataforma(p_admin_password);

  select min((data_envio at time zone 'America/Sao_Paulo')::date) into v_ini
    from leads
   where data_envio is not null
     and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta));

  if v_ini is null then
    return jsonb_build_object('ok', true, 'inicio', null, 'semanas', '[]'::jsonb);
  end if;

  return jsonb_build_object('ok', true,
    'inicio', to_char(v_ini, 'YYYY-MM-DD'),
    'semanas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'semana', n,
               'inicio', to_char(v_ini + (n - 1) * 7, 'YYYY-MM-DD'),
               'fim',    to_char(least(v_ini + n * 7 - 1, v_hoje), 'YYYY-MM-DD'),
               'abordados', coalesce(t.total, 0),
               'operadores', coalesce(t.ops, '{}'::jsonb)
             ) order by n), '[]'::jsonb)
        from generate_series(1, ((v_hoje - v_ini) / 7) + 1) as n
        left join (
          select sem, sum(c)::int as total, jsonb_object_agg(login, c) as ops
            from (
              select (((data_envio at time zone 'America/Sao_Paulo')::date - v_ini) / 7) + 1 as sem,
                     login, count(*)::int as c
                from leads
               where data_envio is not null
                 and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
               group by 1, 2
            ) y
           group by sem
        ) t on t.sem = n
    )
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_admin_ritmo_semanal(text) TO anon, authenticated;

-- Conferência (todas as empresas juntas): abordados por semana desde a primeira abordagem
select ((data_envio at time zone 'America/Sao_Paulo')::date
        - (select min((data_envio at time zone 'America/Sao_Paulo')::date) from leads where data_envio is not null)) / 7 + 1 as semana,
       count(*) as abordados
  from leads
 where data_envio is not null
 group by 1 order by 1;
