-- =====================================================================
-- RESPOSTAS_1 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- Guarda as respostas rápidas da bolha no banco, uma linha por operador.
-- Assim elas não se perdem ao reinstalar/atualizar a extensão nem ao trocar
-- de computador. A extensão só lê/grava as do próprio login (pelo token).
-- =====================================================================
begin;

create table if not exists public.respostas_rapidas (
  login text primary key references public.usuarios(login) on delete cascade,
  dados jsonb not null,
  atualizado_em timestamptz not null default now()
);
alter table public.respostas_rapidas enable row level security;
revoke all on public.respostas_rapidas from anon, authenticated;

create or replace function public.rpc_get_respostas_rapidas(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public
as $$
declare v_login text; v_dados jsonb;
begin
  v_login := _login_por_token(p_token);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada, faça login novamente');
  end if;
  select dados into v_dados from respostas_rapidas where login = v_login;
  return jsonb_build_object('ok', true, 'dados', v_dados);
end;
$$;

create or replace function public.rpc_salvar_respostas_rapidas(p_token text, p_dados jsonb)
returns jsonb language plpgsql security definer
set search_path = public
as $$
declare v_login text;
begin
  v_login := _login_por_token(p_token);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada, faça login novamente');
  end if;
  if p_dados is null or jsonb_typeof(p_dados->'replies') <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'Formato inválido');
  end if;
  if length(p_dados::text) > 400000 then
    return jsonb_build_object('ok', false, 'error', 'Respostas grandes demais para salvar');
  end if;
  insert into respostas_rapidas(login, dados, atualizado_em) values (v_login, p_dados, now())
  on conflict (login) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.rpc_get_respostas_rapidas(text) to anon, authenticated;
grant execute on function public.rpc_salvar_respostas_rapidas(text, jsonb) to anon, authenticated;

commit;

select 'ok' as resultado;
