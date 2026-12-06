-- SEG_3 — PARTE A — rodar no projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- O login deixa de devolver as senhas compartilhadas e as senhas em texto puro são apagadas.
-- NÃO TEM VOLTA: as senhas apagadas não são recuperadas (a extensão atual não usa mais).
begin;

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

  select login, nome_operador, ativo, senha, email_plataforma,
         conta_id_plataforma, limite_pool, email_rhi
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
    'conta_id_plataforma', r.conta_id_plataforma,
    'limite_pool', r.limite_pool,
    'email_rhi', r.email_rhi
  );
end;
$$;

-- Apaga as senhas de plataforma/CRECI que ficavam guardadas em texto puro.
update public.usuarios set senha_plataforma = null where senha_plataforma is not null;
update public.usuarios set senha_rhi = null where senha_rhi is not null;

-- Limpa tentativas com mais de 30 dias
delete from public.login_tentativas where criado_em < now() - interval '30 days';

commit;

-- Conferência: as duas contagens devem dar 0
select count(*) filter (where senha_plataforma is not null) as com_senha_plataforma,
       count(*) filter (where senha_rhi is not null) as com_senha_rhi
  from public.usuarios;
