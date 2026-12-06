-- =====================================================================
-- SEGURANÇA 2 — projeto Site novos talentos (pufxvskozfdvfscqnays)
--
-- Logins do Enriquecimento (nt_enriquecimento_usuarios):
--  - senha guardada com hash bcrypt (as atuais são convertidas e continuam
--    valendo — ninguém precisa trocar);
--  - 5 erros em 15 min trava aquele login por 15 min.
-- =====================================================================
begin;

create extension if not exists pgcrypto;

create table if not exists public.nt_login_tentativas (
  id bigserial primary key,
  chave text not null,
  sucesso boolean not null,
  criado_em timestamptz not null default now()
);
create index if not exists nt_login_tentativas_busca on public.nt_login_tentativas (chave, criado_em desc);
alter table public.nt_login_tentativas enable row level security;
revoke all on public.nt_login_tentativas from anon, authenticated;

create or replace function public._nt_hash_senha_trg()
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
drop trigger if exists trg_hash_senha on public.nt_enriquecimento_usuarios;
create trigger trg_hash_senha before insert or update of senha on public.nt_enriquecimento_usuarios
  for each row execute function public._nt_hash_senha_trg();

-- Mesma assinatura e mesmo retorno de antes: a extensão não muda nada.
create or replace function public.nt_rpc_enriquecimento_login(p_login text, p_senha text)
returns table(ok boolean, nome text)
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_chave text := lower(trim(coalesce(p_login, ''))); v_falhas int; v_nome text; v_hash text; v_ok boolean;
begin
  select count(*) into v_falhas from nt_login_tentativas t
   where t.chave = v_chave and not t.sucesso and t.criado_em > now() - interval '15 minutes';
  if v_falhas >= 5 then return; end if;

  select u.nome, u.senha into v_nome, v_hash
    from nt_enriquecimento_usuarios u
   where lower(trim(u.login)) = v_chave and u.ativo = true
   limit 1;

  v_ok := coalesce(v_hash, '') <> '' and coalesce(trim(p_senha), '') <> '' and (
            case when v_hash ~ '^\$2[aby]\$' then crypt(trim(p_senha), v_hash) = v_hash
                 else v_hash = trim(p_senha) end);

  begin
    insert into nt_login_tentativas(chave, sucesso) values (v_chave, v_ok);
  exception when others then null; end;

  if not v_ok then
    perform pg_sleep(0.3);
    return;
  end if;
  ok := true; nome := v_nome;
  return next;
end;
$$;
grant execute on function public.nt_rpc_enriquecimento_login(text, text) to anon, authenticated;

-- Converte as senhas atuais (sem espaços nas pontas, igual o login comparava)
update public.nt_enriquecimento_usuarios set senha = crypt(trim(senha), gen_salt('bf', 8))
 where senha is not null and senha <> '' and senha !~ '^\$2[aby]\$';

commit;

select count(*) filter (where senha ~ '^\$2[aby]\$') as com_hash,
       count(*) filter (where senha !~ '^\$2[aby]\$') as sem_hash
  from public.nt_enriquecimento_usuarios;
