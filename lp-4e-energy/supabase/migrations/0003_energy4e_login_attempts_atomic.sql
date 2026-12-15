-- Limite do login do /dashboard à prova de tentativas simultâneas (5 por IP a cada 15 min → 429;
-- ver src/server/analytics/rate-limit.js). Usa a tabela da migration 0002, que não muda de formato.
-- Pode ser aplicada ANTES do deploy: a versão anterior do site continua funcionando igual.
-- Enquanto não for aplicada, o login segue funcionando com o limite só em memória (por instância).
-- Não apaga nenhuma linha. Idempotente: pode rodar de novo.
-- Projeto compartilhado: tudo daqui começa com energy4e_.

-- Reafirma o acesso só pela service role (API na Vercel). RLS ligado sem policies = bloqueado para anon/authenticated.
alter table public.energy4e_login_attempts enable row level security;
revoke all on public.energy4e_login_attempts from anon, authenticated;
revoke all on sequence public.energy4e_login_attempts_id_seq from anon, authenticated;
grant select, insert on public.energy4e_login_attempts to service_role;
grant usage, select on sequence public.energy4e_login_attempts_id_seq to service_role;

-- Confere o limite e registra a tentativa num passo só, ANTES de a senha ser conferida.
-- Devolve os segundos de espera: 0 = tentativa registrada, pode conferir a senha.
-- A trava por ip_hash vale até o fim da transação: chamadas simultâneas do mesmo IP entram em fila, e cada
-- uma já enxerga as tentativas das anteriores. Tentativa bloqueada não é gravada (não estende o bloqueio).
-- Login certo grava uma linha com success = true: tudo o que veio antes dela deixa de contar.
create or replace function public.energy4e_register_login_attempt(p_ip_hash text, p_max_attempts int, p_window_seconds int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window   interval := make_interval(secs => p_window_seconds);
  v_now      timestamptz;
  v_since    timestamptz;
  v_blocking timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('energy4e_login:' || p_ip_hash, 0));
  v_now := clock_timestamp();  -- depois da trava: now() seria o início da espera na fila

  -- Conta a partir do início da janela ou do último login certo, o que for mais recente
  select greatest(v_now - v_window, max(a.created_at)) into v_since
  from public.energy4e_login_attempts a
  where a.ip_hash = p_ip_hash and a.success;

  -- A tentativa que precisa sair da janela para abrir vaga
  select a.created_at into v_blocking
  from public.energy4e_login_attempts a
  where a.ip_hash = p_ip_hash and not a.success and a.created_at > v_since
  order by a.created_at desc
  offset greatest(p_max_attempts, 1) - 1
  limit 1;

  if v_blocking is not null then
    return greatest(1, ceil(extract(epoch from (v_blocking + v_window - v_now)))::int);
  end if;

  insert into public.energy4e_login_attempts (ip_hash, success, created_at) values (p_ip_hash, false, v_now);
  return 0;
end;
$$;

revoke all on function public.energy4e_register_login_attempt(text, int, int) from public, anon, authenticated;
grant execute on function public.energy4e_register_login_attempt(text, int, int) to service_role;

-- A API do Supabase passa a enxergar a função nova na hora
notify pgrst, 'reload schema';
