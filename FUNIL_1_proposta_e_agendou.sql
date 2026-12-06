-- =====================================================================
-- FUNIL_1 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
--
-- Funil do lead:  Abordado -> Respondeu -> Recebeu a proposta -> Agendou
-- e, ao lado, "Pararam na proposta" (recebeu a proposta e não agendou).
--
--  - leads.proposta_em: carimbada quando o operador usa, na bolha, uma
--    resposta marcada como "apresentação da empresa".
--  - leads.agendou_em: carimbada quando o lead vira AGENDADO/CONTRATADO.
--    Fica gravada mesmo se depois ele desistir ou for cancelado.
--  - Não existe prazo: os números ficam valendo até o responsável clicar em
--    "Nova contagem" para aquele operador (em /agendamentos).
--  - "Nova contagem" NÃO apaga nada: os leads, as respostas e o histórico
--    continuam no banco. Só muda a data a partir da qual o funil conta, e
--    os números da contagem anterior ficam guardados em funil_ciclos para
--    comparar o antes e o depois.
--  - Coerência: quem agendou também recebeu a proposta; quem recebeu a
--    proposta também respondeu.
-- =====================================================================
begin;

alter table public.leads add column if not exists proposta_em timestamptz;
alter table public.leads add column if not exists agendou_em timestamptz;

-- Início da contagem atual de cada operador (null = desde sempre).
alter table public.usuarios add column if not exists funil_desde timestamptz;

-- Contagens encerradas, para comparar depois.
create table if not exists public.funil_ciclos (
  id bigserial primary key,
  login text not null references public.usuarios(login) on delete cascade,
  inicio timestamptz,
  fim timestamptz not null default now(),
  nota text,
  numeros jsonb not null,
  encerrado_por text
);
create index if not exists idx_funil_ciclos_login on public.funil_ciclos (login, fim desc);
alter table public.funil_ciclos enable row level security;
revoke all on public.funil_ciclos from anon, authenticated;

-- Carimbos automáticos pela etapa do lead (substitui a versão do RESP_1).
create or replace function public._lead_marca_resposta_trg()
returns trigger language plpgsql
as $$
declare v_st text := upper(coalesce(new.status, ''));
begin
  if v_st in ('AGENDADO', 'CONTRATADO') then
    if new.agendou_em is null then new.agendou_em := now(); end if;
    if new.proposta_em is null then new.proposta_em := new.agendou_em; end if;
  end if;
  if new.respondeu_em is null and (v_st in ('RESPONDEU', 'SEM_INTERESSE', 'AGENDADO', 'CONTRATADO') or new.proposta_em is not null) then
    new.respondeu_em := now();
  end if;
  return new;
end;
$$;
drop trigger if exists trg_lead_marca_resposta on public.leads;
create trigger trg_lead_marca_resposta before insert or update of status, proposta_em on public.leads
  for each row execute function public._lead_marca_resposta_trg();

-- Histórico: quem já passou por AGENDADO/CONTRATADO.
update public.leads l set agendou_em = e.quando
  from (select lead_id, min(criado_em) as quando
          from public.lead_events
         where upper(coalesce(status_novo, '')) in ('AGENDADO', 'CONTRATADO')
         group by lead_id) e
 where l.id = e.lead_id and l.agendou_em is null;
update public.leads set agendou_em = coalesce(respondeu_em, data_envio, data_coleta, now())
 where agendou_em is null and upper(coalesce(status, '')) in ('AGENDADO', 'CONTRATADO');
update public.leads set proposta_em = agendou_em where proposta_em is null and agendou_em is not null;
update public.leads set respondeu_em = proposta_em where respondeu_em is null and proposta_em is not null;

-- A bolha chama isto quando o operador usa a resposta de "proposta da empresa".
create or replace function public.rpc_marcar_lead_proposta(p_token text, p_id bigint)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare v_login text; v_rows int;
begin
  v_login := _login_por_token(p_token);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada, faça login novamente');
  end if;
  update leads set proposta_em = now()
   where id = p_id and login = v_login and proposta_em is null;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    insert into lead_events(lead_id, login, tipo, detalhe)
    values (p_id, v_login, 'PROPOSTA_ENVIADA', 'Proposta da empresa enviada pela bolha do WhatsApp');
  end if;
  return jsonb_build_object('ok', true, 'novo', v_rows > 0);
end;
$$;
grant execute on function public.rpc_marcar_lead_proposta(text, bigint) to anon, authenticated;

-- Mesma função de contagem do RESP_1, agora com o funil completo.
-- (As RPCs rpc_taxa_resposta e rpc_admin_taxa_resposta continuam as mesmas:
--  elas só repassam o que esta função devolve.)
create or replace function public._taxa_resposta_calc(p_logins text[], p_desde timestamptz)
returns jsonb language sql stable
set search_path = public
as $$
  with base as (
    select l.respondeu_em is not null or l.proposta_em is not null or l.agendou_em is not null as respondeu,
           l.proposta_em is not null or l.agendou_em is not null as proposta,
           l.agendou_em is not null as agendou,
           upper(l.status) = 'SEM_INTERESSE' as sem_interesse
      from leads l
      join usuarios u on u.login = l.login
     where l.login = any(p_logins)
       and (l.data_envio is not null or l.respondeu_em is not null or l.proposta_em is not null
            or l.agendou_em is not null or upper(l.status) = 'ENVIADO')
       and (p_desde is null or coalesce(l.data_envio, l.respondeu_em, l.proposta_em, l.agendou_em) >= p_desde)
       -- só o que foi abordado depois da última "Nova contagem" do operador
       and (u.funil_desde is null or coalesce(l.data_envio, l.respondeu_em, l.proposta_em, l.agendou_em) >= u.funil_desde)
  ), n as (
    select count(*) as abordados,
           count(*) filter (where respondeu) as responderam,
           count(*) filter (where proposta) as proposta,
           count(*) filter (where agendou) as agendaram,
           count(*) filter (where proposta and not agendou) as pararam_na_proposta,
           count(*) filter (where sem_interesse) as sem_interesse
      from base
  )
  select jsonb_build_object(
    'abordados', abordados,
    'responderam', responderam,
    'proposta', proposta,
    'agendaram', agendaram,
    'agendados', agendaram,                 -- nome antigo, mantido p/ versões anteriores
    'pararam_na_proposta', pararam_na_proposta,
    'sem_interesse', sem_interesse,
    'taxa_pct',     case when abordados   = 0 then 0 else round(100.0 * responderam / abordados, 1) end,
    'proposta_pct', case when responderam = 0 then 0 else round(100.0 * proposta / responderam, 1) end,
    'agendou_pct',  case when proposta    = 0 then 0 else round(100.0 * agendaram / proposta, 1) end
  ) from n;
$$;
revoke execute on function public._taxa_resposta_calc(text[], timestamptz) from public, anon, authenticated;

-- Bolha: números do próprio operador + desde quando a contagem vale.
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
    'desde', (select funil_desde from usuarios where login = v_login),
    'hoje',  _taxa_resposta_calc(array[v_login], current_date::timestamptz),
    'd7',    _taxa_resposta_calc(array[v_login], now() - interval '7 days'),
    'd30',   _taxa_resposta_calc(array[v_login], now() - interval '30 days'),
    'total', _taxa_resposta_calc(array[v_login], null));
end;
$$;
grant execute on function public.rpc_taxa_resposta(text) to anon, authenticated;

-- Responsável: funil geral e por operador, com o início da contagem e as
-- contagens anteriores de cada um.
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
      select coalesce(jsonb_agg(x order by (x->'total'->>'abordados')::int desc, x->>'login'), '[]'::jsonb)
      from (
        select jsonb_build_object(
          'login', u.login, 'nome_operador', u.nome_operador,
          'desde', u.funil_desde,
          'd7',    _taxa_resposta_calc(array[u.login], now() - interval '7 days'),
          'd30',   _taxa_resposta_calc(array[u.login], now() - interval '30 days'),
          'total', _taxa_resposta_calc(array[u.login], null),
          'ciclos', (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', c.id, 'inicio', c.inicio, 'fim', c.fim, 'nota', c.nota, 'numeros', c.numeros)
                              order by c.fim desc), '[]'::jsonb)
                       from (select * from funil_ciclos fc where fc.login = u.login order by fc.fim desc limit 6) c)
        ) as x
        from usuarios u
        where u.login = any(v_logins)
          and (u.funil_desde is not null
               or exists (select 1 from leads l where l.login = u.login and (l.data_envio is not null or l.respondeu_em is not null)))
      ) t
    ));
end;
$$;
grant execute on function public.rpc_admin_taxa_resposta(text) to anon, authenticated;

-- "Nova contagem": guarda os números atuais do operador como um ciclo
-- encerrado e passa a contar do zero a partir de agora. Não apaga leads.
create or replace function public.rpc_admin_reiniciar_funil(p_admin_password text, p_login text, p_nota text default null)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare v_admin text; v_conta text; v_desde timestamptz; v_numeros jsonb;
begin
  if not _admin_password_ok(p_admin_password) then
    return jsonb_build_object('ok', false, 'error', 'Senha de admin incorreta');
  end if;
  v_conta := _admin_conta_plataforma(p_admin_password);
  select funil_desde into v_desde from usuarios
   where login = p_login and (v_conta is null or conta_id_plataforma = v_conta);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Operador não encontrado ou fora da sua empresa');
  end if;

  v_numeros := _taxa_resposta_calc(array[p_login], null);
  v_admin := _admin_resolver(p_admin_password);

  insert into funil_ciclos(login, inicio, fim, nota, numeros, encerrado_por)
  values (p_login,
          coalesce(v_desde, (select min(data_envio) from leads where login = p_login)),
          now(), nullif(trim(coalesce(p_nota, '')), ''), v_numeros, v_admin);
  update usuarios set funil_desde = now() where login = p_login;

  return jsonb_build_object('ok', true, 'encerrado', v_numeros);
end;
$$;
grant execute on function public.rpc_admin_reiniciar_funil(text, text, text) to anon, authenticated;

commit;

-- Conferência: o funil de cada operador
select u.login,
       (public._taxa_resposta_calc(array[u.login], null)) as funil
  from public.usuarios u
 where exists (select 1 from public.leads l where l.login = u.login and l.data_envio is not null)
 order by u.login;
