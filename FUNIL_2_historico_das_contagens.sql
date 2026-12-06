-- =====================================================================
-- FUNIL_2 — projeto catho-coletor (lrejfhsomfxyaoshmpzz)
-- Histórico das contagens: quando o responsável clica em "Nova contagem",
-- os números anteriores continuam guardados (tabela funil_ciclos, criada
-- no FUNIL_1). Este script só faz esses números aparecerem também para o
-- próprio operador, na bolha, e aumenta de 6 para 60 as contagens
-- anteriores mostradas ao responsável. Não altera nem apaga dado nenhum.
-- =====================================================================
begin;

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
    -- Contagens encerradas deste operador (só os números), da mais recente
    -- para a mais antiga — o histórico da operação inteira.
    'ciclos', (select coalesce(jsonb_agg(jsonb_build_object(
                        'id', c.id, 'inicio', c.inicio, 'fim', c.fim, 'nota', c.nota, 'numeros', c.numeros)
                        order by c.fim desc), '[]'::jsonb)
                 from funil_ciclos c where c.login = v_login),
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
                       from (select * from funil_ciclos fc where fc.login = u.login order by fc.fim desc limit 60) c)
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

commit;

select 'ok' as resultado;
