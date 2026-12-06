-- =====================================================================
-- DASH_1 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- Corrige os números da Visão Geral em /agendamentos:
--  1) "106% abordados": abordados contava leads excluídos, mas o total
--     coletado não. Agora existe o total bruto (mesma base) para a conta.
--  2) "Hoje" virava o dia às 21h (horário UTC). Agora é horário de Brasília.
--  3) Novo: abordagens por dia da semana e por dia (últimos 30 dias) — o
--     gráfico que existia era de AGENDAMENTOS (data marcada da entrevista),
--     por isso sábado aparecia zerado.
-- É a mesma função de antes, só com esses acréscimos.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.rpc_admin_dashboard(p_admin_password text)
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

  return jsonb_build_object('ok', true,
    'leads_total', (
      select count(*) from leads
      where status <> 'EXCLUIDO'
        and (coalesce(telefone,'') <> '' or coalesce(telefone2,'') <> '')
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'leads_total_bruto', (
      select count(*) from leads
      where (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'leads_enviados_ativos', (
      select count(*) from leads
      where (status = 'ENVIADO' or data_envio is not null)
        and status <> 'EXCLUIDO'
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'leads_enviados', (
      select count(*) from leads
      where (status = 'ENVIADO' or data_envio is not null)
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'abordados_hoje', (
      select count(*) from leads
      where data_envio >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'abordados_7d', (
      select count(*) from leads
      where data_envio >= now() - interval '7 days'
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'abordados_15d', (
      select count(*) from leads
      where data_envio >= now() - interval '15 days'
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'abordados_21d', (
      select count(*) from leads
      where data_envio >= now() - interval '21 days'
        and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'operacao_inicio', (
      select to_char(min(data_coleta), 'YYYY-MM-DD') from leads
      where (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'operacao_dias', (
      select greatest(1, (current_date - min(data_coleta)::date) + 1) from leads
      where (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
    ),
    'leads_por_operador', (
      select coalesce(jsonb_agg(jsonb_build_object('login', login, 'total', total, 'enviados', enviados)), '[]'::jsonb)
      from (
        select login, count(*) total, count(*) filter (where status='ENVIADO' or data_envio is not null) enviados
        from leads
        where status <> 'EXCLUIDO'
          and (coalesce(telefone,'') <> '' or coalesce(telefone2,'') <> '')
          and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by login order by total desc
      ) t
    ),
    'agendamentos_por_status', (
      select coalesce(jsonb_agg(jsonb_build_object('status', status, 'total', total)), '[]'::jsonb)
      from (
        select status, count(*) total from agendamentos
        where (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by status
      ) t
    ),
    'agendamentos_por_operador', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'login', login, 'nome_operador', nome_operador, 'total', total, 'confirmados', confirmados
      ) order by total desc), '[]'::jsonb)
      from (
        select login, max(nome_operador) as nome_operador, count(*) total,
               count(*) filter (where status not in ('AGENDADO')) confirmados
        from agendamentos
        where (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by login
      ) t
    ),
    'entrevistadores', (
      select coalesce(jsonb_agg(jsonb_build_object('entrevistador', entrevistador, 'total', total)), '[]'::jsonb)
      from (
        select entrevistador, count(*) total from agendamentos
        where entrevistador is not null and entrevistador <> ''
          and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by entrevistador order by total desc
      ) t
    ),
    'ultimos_30_dias', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'total', total) order by dia), '[]'::jsonb)
      from (
        select (data_agendamento::timestamp)::date as dia, count(*) as total
        from agendamentos
        where data_agendamento ~ '^\d{4}-\d{2}-\d{2}'
          and (data_agendamento::timestamp)::date >= (current_date - interval '30 days')
          and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by dia
      ) t
    ),
    'abordagens_por_dia_semana', (
      select coalesce(jsonb_agg(jsonb_build_object('dow', dow, 'total', total) order by dow), '[]'::jsonb)
      from (
        select extract(dow from data_envio at time zone 'America/Sao_Paulo')::int as dow, count(*) as total
        from leads
        where data_envio is not null
          and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by 1
      ) t
    ),
    'abordagens_30_dias', (
      select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'total', total) order by dia), '[]'::jsonb)
      from (
        select (data_envio at time zone 'America/Sao_Paulo')::date as dia, count(*) as total
        from leads
        where data_envio >= now() - interval '30 days'
          and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by 1
      ) t
    ),
    'por_dia_semana', (
      select coalesce(jsonb_agg(jsonb_build_object('dow', dow, 'total', total) order by dow), '[]'::jsonb)
      from (
        select extract(dow from data_agendamento::timestamp)::int as dow, count(*) as total
        from agendamentos
        where data_agendamento ~ '^\d{4}-\d{2}-\d{2}'
          and (v_conta is null or login in (select login from usuarios where conta_id_plataforma = v_conta))
        group by dow
      ) t
    )
  );
end;
$function$;

-- Conferência: abordados por operador (todos, sem filtro de empresa)
select l.login,
       count(*) as leads_total,
       count(*) filter (where l.status = 'EXCLUIDO') as excluidos,
       count(*) filter (where l.data_envio is not null or l.status = 'ENVIADO') as abordados,
       count(*) filter (where (l.data_envio is not null or l.status = 'ENVIADO') and l.status = 'EXCLUIDO') as abordados_e_excluidos,
       count(*) filter (where extract(dow from l.data_envio at time zone 'America/Sao_Paulo') = 6) as abordados_sabado,
       max(u.conta_id_plataforma) as empresa
  from leads l left join usuarios u on u.login = l.login
 group by l.login order by abordados desc;
