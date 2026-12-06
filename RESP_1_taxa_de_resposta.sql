-- =====================================================================
-- TAXA DE RESPOSTA — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
--
-- 1) leads.respondeu_em: data em que o lead respondeu. É carimbada sozinha
--    quando o status vira RESPONDEU, SEM_INTERESSE, AGENDADO ou CONTRATADO
--    (quem agendou ou foi contratado também respondeu). Não é apagada se o
--    lead mudar de etapa depois — a resposta continua contando.
-- 2) rpc_taxa_resposta(p_token): números do próprio operador (bolha).
-- 3) rpc_admin_taxa_resposta(p_admin_password): números por operador, para
--    o responsável ver em /agendamentos.
--
-- "Abordado" = lead com data de envio (ou marcado como respondido).
-- Os períodos (hoje, 7 e 30 dias) contam pela data da abordagem.
-- =====================================================================
begin;

alter table public.leads add column if not exists respondeu_em timestamptz;
create index if not exists idx_leads_respondeu on public.leads (login) where respondeu_em is not null;

create or replace function public._lead_marca_resposta_trg()
returns trigger language plpgsql
as $$
begin
  if new.respondeu_em is null
     and upper(coalesce(new.status, '')) in ('RESPONDEU', 'SEM_INTERESSE', 'AGENDADO', 'CONTRATADO') then
    new.respondeu_em := now();
  end if;
  return new;
end;
$$;
drop trigger if exists trg_lead_marca_resposta on public.leads;
create trigger trg_lead_marca_resposta before insert or update of status on public.leads
  for each row execute function public._lead_marca_resposta_trg();

-- Histórico: quem já passou por AGENDADO/CONTRATADO conta como "respondeu".
update public.leads l set respondeu_em = e.quando
  from (select lead_id, min(criado_em) as quando
          from public.lead_events
         where upper(coalesce(status_novo, '')) in ('AGENDADO', 'CONTRATADO')
         group by lead_id) e
 where l.id = e.lead_id and l.respondeu_em is null;
update public.leads set respondeu_em = coalesce(data_envio, data_coleta, now())
 where respondeu_em is null and upper(coalesce(status, '')) in ('AGENDADO', 'CONTRATADO');

-- Conta para um conjunto de logins, desde uma data (null = tudo).
create or replace function public._taxa_resposta_calc(p_logins text[], p_desde timestamptz)
returns jsonb language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'abordados', count(*),
    'responderam', count(*) filter (where respondeu_em is not null),
    'sem_interesse', count(*) filter (where upper(status) = 'SEM_INTERESSE'),
    'agendados', count(*) filter (where upper(status) in ('AGENDADO', 'CONTRATADO')),
    'taxa_pct', case when count(*) = 0 then 0
                     else round(100.0 * count(*) filter (where respondeu_em is not null) / count(*), 1) end
  )
  from leads
  where login = any(p_logins)
    and (data_envio is not null or respondeu_em is not null or upper(status) = 'ENVIADO')
    and (p_desde is null or coalesce(data_envio, respondeu_em) >= p_desde);
$$;
revoke execute on function public._taxa_resposta_calc(text[], timestamptz) from public, anon, authenticated;

create or replace function public.rpc_taxa_resposta(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public
as $$
declare v_login text;
begin
  v_login := _login_por_token(p_token);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada, faça login novamente');
  end if;
  return jsonb_build_object('ok', true,
    'hoje',  _taxa_resposta_calc(array[v_login], current_date::timestamptz),
    'd7',    _taxa_resposta_calc(array[v_login], now() - interval '7 days'),
    'd30',   _taxa_resposta_calc(array[v_login], now() - interval '30 days'),
    'total', _taxa_resposta_calc(array[v_login], null));
end;
$$;
grant execute on function public.rpc_taxa_resposta(text) to anon, authenticated;

create or replace function public.rpc_admin_taxa_resposta(p_admin_password text)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare v_conta text; v_logins text[];
begin
  if not _admin_password_ok(p_admin_password) then
    return jsonb_build_object('ok', false, 'error', 'Senha de admin incorreta');
  end if;
  v_conta := _admin_conta_plataforma(p_admin_password);
  select coalesce(array_agg(login), '{}') into v_logins
    from usuarios where v_conta is null or conta_id_plataforma = v_conta;

  return jsonb_build_object('ok', true,
    'geral', jsonb_build_object(
      'hoje',  _taxa_resposta_calc(v_logins, current_date::timestamptz),
      'd7',    _taxa_resposta_calc(v_logins, now() - interval '7 days'),
      'd30',   _taxa_resposta_calc(v_logins, now() - interval '30 days'),
      'total', _taxa_resposta_calc(v_logins, null)),
    'operadores', (
      select coalesce(jsonb_agg(x order by (x->'total'->>'abordados')::int desc), '[]'::jsonb)
      from (
        select jsonb_build_object(
          'login', u.login, 'nome_operador', u.nome_operador,
          'd7',    _taxa_resposta_calc(array[u.login], now() - interval '7 days'),
          'd30',   _taxa_resposta_calc(array[u.login], now() - interval '30 days'),
          'total', _taxa_resposta_calc(array[u.login], null)) as x
        from usuarios u
        where u.login = any(v_logins)
      ) t
      where (x->'total'->>'abordados')::int > 0
    ));
end;
$$;
grant execute on function public.rpc_admin_taxa_resposta(text) to anon, authenticated;

commit;

-- Conferência
select count(*) filter (where data_envio is not null) as abordados,
       count(*) filter (where respondeu_em is not null) as ja_contam_como_respondeu
  from public.leads;
