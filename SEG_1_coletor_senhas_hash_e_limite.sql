-- =====================================================================
-- SEGURANÇA 1 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
--
-- 1) Senhas de operadores e admins passam a ser guardadas com hash bcrypt
--    (não dá mais para ler a senha de volta). Ninguém precisa trocar senha:
--    as atuais são convertidas e continuam funcionando.
-- 2) Limite de tentativas: operador — 5 erros em 15 min trava o login dele
--    por 15 min; painel admin — 30 erros em 15 min trava o painel.
-- 3) rpc_sessao_plataformas: usada pelo servidor (/api/ext-sessao) para
--    conferir o login do operador sem nenhuma senha.
-- 4) rpc_admin_get_senha (devolvia a senha do operador) é desligada.
--
-- Mantém por enquanto o rpc_login devolvendo senha_plataforma/senha_rhi,
-- para a versão antiga da extensão (loja) continuar funcionando. Isso é
-- retirado no SEG_3, depois que a versão nova for publicada.
-- =====================================================================
begin;

create extension if not exists pgcrypto;

-- ---------- tentativas de login ----------
create table if not exists public.login_tentativas (
  id bigserial primary key,
  tipo text not null,            -- 'operador' | 'admin'
  chave text not null,           -- login do operador | 'painel'
  sucesso boolean not null,
  criado_em timestamptz not null default now()
);
create index if not exists login_tentativas_busca on public.login_tentativas (tipo, chave, criado_em desc);
alter table public.login_tentativas enable row level security;
revoke all on public.login_tentativas from anon, authenticated;

-- ---------- conferir senha (hash bcrypt; aceita texto puro só durante a conversão) ----------
create or replace function public._senha_confere(p_guardada text, p_digitada text)
returns boolean language sql immutable
set search_path = public, extensions
as $$
  select case
    when p_guardada is null or p_digitada is null or p_digitada = '' then false
    when p_guardada ~ '^\$2[aby]\$' then crypt(p_digitada, p_guardada) = p_guardada
    else p_guardada = p_digitada
  end;
$$;

-- ---------- toda senha gravada vira hash (vale para painel, RPCs, qualquer caminho) ----------
create or replace function public._hash_senha_trg()
returns trigger language plpgsql
set search_path = public, extensions
as $$
begin
  if new.senha is not null and new.senha <> '' and new.senha !~ '^\$2[aby]\$' then
    new.senha := crypt(new.senha, gen_salt('bf', 8));
  end if;
  return new;
end;
$$;
drop trigger if exists trg_hash_senha on public.usuarios;
create trigger trg_hash_senha before insert or update of senha on public.usuarios
  for each row execute function public._hash_senha_trg();
drop trigger if exists trg_hash_senha on public.admins;
create trigger trg_hash_senha before insert or update of senha on public.admins
  for each row execute function public._hash_senha_trg();

-- ---------- admin: descobre quem é pela senha (com trava e cache na transação) ----------
create or replace function public._admin_resolver(p_admin_password text)
returns text language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_k text; v_c text; v_login text; r record; v_falhas int;
begin
  if coalesce(p_admin_password, '') = '' then return null; end if;
  v_k := 'rhimob.adm_' || left(encode(digest(p_admin_password, 'sha256'), 'hex'), 24);
  v_c := current_setting(v_k, true);
  if v_c is not null and v_c <> '' then return nullif(v_c, '-'); end if;

  select count(*) into v_falhas from login_tentativas
   where tipo = 'admin' and not sucesso and criado_em > now() - interval '15 minutes';
  if v_falhas >= 30 then
    perform set_config(v_k, '-', true);
    return null;
  end if;

  for r in select login, senha from admins where ativo = true order by login loop
    if _senha_confere(r.senha, p_admin_password) then v_login := r.login; exit; end if;
  end loop;

  if v_login is null then
    begin insert into login_tentativas(tipo, chave, sucesso) values ('admin', 'painel', false);
    exception when others then null; end;
    perform pg_sleep(0.4);
  end if;
  perform set_config(v_k, coalesce(v_login, '-'), true);
  return v_login;
end;
$$;

create or replace function public._admin_password_ok(p_admin_password text)
returns boolean language sql volatile
set search_path = public, extensions
as $$ select public._admin_resolver(p_admin_password) is not null; $$;

create or replace function public._admin_password_full_ok(p_admin_password text)
returns boolean language sql volatile
set search_path = public, extensions
as $$
  select exists(select 1 from admins
                 where login = public._admin_resolver(p_admin_password)
                   and ativo = true and nivel = 'completo');
$$;

create or replace function public._admin_conta_plataforma(p_admin_password text)
returns text language sql volatile
set search_path = public, extensions
as $$
  select conta_id_plataforma from admins
   where login = public._admin_resolver(p_admin_password) and ativo = true
   limit 1;
$$;

create or replace function public.rpc_admin_verificar_senha(p_admin_password text, p_login text default null)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_login text := public._admin_resolver(p_admin_password);
begin
  if v_login is null or (p_login is not null and p_login <> '' and p_login <> v_login) then
    return jsonb_build_object('ok', false, 'conta_id_plataforma', null);
  end if;
  return jsonb_build_object('ok', true,
    'conta_id_plataforma', (select conta_id_plataforma from admins where login = v_login));
end;
$$;

create or replace function public.rpc_admin_login(p_admin_password text, p_ip text default null)
returns jsonb language plpgsql security definer
set search_path = public, extensions
as $$
declare v_login text; v_nome text; v_nivel text; v_conta text; v_ant_em timestamptz; v_ant_ip text;
begin
  v_login := public._admin_resolver(p_admin_password);
  if v_login is null then
    return jsonb_build_object('ok', false, 'error', 'Senha de admin incorreta (ou muitas tentativas erradas — aguarde 15 minutos).');
  end if;
  select nome, nivel, conta_id_plataforma, ultimo_login_em, ultimo_login_ip
    into v_nome, v_nivel, v_conta, v_ant_em, v_ant_ip
    from admins where login = v_login;
  update admins set ultimo_login_em = now(), ultimo_login_ip = p_ip where login = v_login;
  begin insert into login_tentativas(tipo, chave, sucesso) values ('admin', 'painel', true);
  exception when others then null; end;
  return jsonb_build_object('ok', true, 'login', v_login, 'nome', v_nome, 'nivel', v_nivel,
    'conta_id_plataforma', v_conta, 'login_anterior_em', v_ant_em, 'login_anterior_ip', v_ant_ip);
end;
$$;

-- ---------- login do operador (hash + limite de tentativas) ----------
create or replace function public.rpc_login(p_usuario text, p_senha text)
returns jsonb language plpgsql security definer
set search_path = public, extensions
as $$
declare r record; v_chave text := lower(trim(coalesce(p_usuario, ''))); v_falhas int; v_token text;
begin
  select count(*) into v_falhas from login_tentativas
   where tipo = 'operador' and chave = v_chave and not sucesso
     and criado_em > now() - interval '15 minutes';
  if v_falhas >= 5 then
    return jsonb_build_object('ok', false, 'error', 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.');
  end if;

  select login, nome_operador, ativo, senha, email_plataforma, senha_plataforma,
         conta_id_plataforma, limite_pool, email_rhi, senha_rhi
    into r
    from usuarios where lower(trim(login)) = v_chave
    limit 1;

  if not found then
    insert into login_tentativas(tipo, chave, sucesso) values ('operador', v_chave, false);
    perform pg_sleep(0.3);
    return jsonb_build_object('ok', false, 'error', 'Usuário ou senha incorretos');
  end if;
  if not public._senha_confere(r.senha, p_senha) then
    insert into login_tentativas(tipo, chave, sucesso) values ('operador', v_chave, false);
    perform pg_sleep(0.3);
    return jsonb_build_object('ok', false, 'error', 'Usuário ou senha incorretos');
  end if;
  if r.ativo is not true then
    return jsonb_build_object('ok', false, 'error', 'Usuário inativo');
  end if;

  insert into login_tentativas(tipo, chave, sucesso) values ('operador', v_chave, true);
  v_token := encode(gen_random_bytes(24), 'hex');
  update usuarios set session_token = v_token, session_token_expira = now() + interval '30 days'
   where login = r.login;

  return jsonb_build_object(
    'ok', true, 'nome_operador', r.nome_operador, 'login', r.login, 'token', v_token,
    'email_plataforma', r.email_plataforma,
    'senha_plataforma', r.senha_plataforma,   -- sai no SEG_3 (compatibilidade com a versão antiga)
    'conta_id_plataforma', r.conta_id_plataforma,
    'limite_pool', r.limite_pool,
    'email_rhi', r.email_rhi,
    'senha_rhi', r.senha_rhi                  -- sai no SEG_3
  );
end;
$$;

-- ---------- conferência de sessão para o servidor (/api/ext-*) ----------
create or replace function public.rpc_sessao_plataformas(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public
as $$
declare r record;
begin
  if coalesce(p_token, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada');
  end if;
  select login, nome_operador, email_plataforma, conta_id_plataforma, limite_pool, email_rhi
    into r
    from usuarios
   where session_token = p_token and session_token_expira > now() and ativo = true
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Sessão inválida ou expirada');
  end if;
  return jsonb_build_object('ok', true, 'login', r.login, 'nome_operador', r.nome_operador,
    'email_plataforma', r.email_plataforma, 'conta_id_plataforma', r.conta_id_plataforma,
    'limite_pool', r.limite_pool, 'email_rhi', r.email_rhi);
end;
$$;
grant execute on function public.rpc_sessao_plataformas(text) to anon, authenticated;

-- ---------- desliga a função que devolvia a senha do operador ----------
create or replace function public.rpc_admin_get_senha(p_admin_password text, p_login text)
returns jsonb language sql
as $$ select jsonb_build_object('ok', false, 'error', 'Função desativada: as senhas agora são guardadas criptografadas.'); $$;

-- ---------- funções internas não podem ser chamadas de fora ----------
revoke execute on function public._senha_confere(text, text) from public, anon, authenticated;
revoke execute on function public._admin_resolver(text) from public, anon, authenticated;
revoke execute on function public._admin_password_ok(text) from public, anon, authenticated;
revoke execute on function public._admin_password_full_ok(text) from public, anon, authenticated;
revoke execute on function public._admin_conta_plataforma(text) from public, anon, authenticated;
revoke execute on function public._login_por_token(text) from public, anon, authenticated;

-- ---------- converte as senhas atuais para hash ----------
update public.usuarios set senha = crypt(senha, gen_salt('bf', 8))
 where senha is not null and senha <> '' and senha !~ '^\$2[aby]\$';
update public.admins set senha = crypt(senha, gen_salt('bf', 8))
 where senha is not null and senha <> '' and senha !~ '^\$2[aby]\$';

commit;

-- Conferência: todas as senhas devem aparecer como "com hash"
select 'operadores' as tabela,
       count(*) filter (where senha ~ '^\$2[aby]\$') as com_hash,
       count(*) filter (where senha !~ '^\$2[aby]\$') as sem_hash
  from public.usuarios
union all
select 'admins',
       count(*) filter (where senha ~ '^\$2[aby]\$'),
       count(*) filter (where senha !~ '^\$2[aby]\$')
  from public.admins;
