// Limite de tentativas do login do /dashboard: no máximo 5 por IP a cada 15 min → 429 + Retry-After.
// A tentativa é registrada ANTES de conferir a senha, e conferir + registrar é um passo só. Assim, chamadas
// simultâneas disputam as mesmas 5 vagas. Login certo zera a conta do IP.
// Duas camadas, vale a mais restritiva:
//  1) Map em memória: vale só para a instância da função que atendeu (a Vercel pode subir várias e
//     reciclá-las a qualquer hora). Roda sem await, então nada passa no meio. Segura o limite sozinho se o
//     banco não estiver configurado, falhar ou ainda não tiver a migration 0003.
//  2) RPC energy4e_register_login_attempt no Supabase (migration 0003, sobre a tabela da 0002): vale para
//     todas as instâncias, com trava por IP dentro da transação.
// O IP nunca é gravado: só sha256(salt fixo do projeto + IP).
import { createHash } from 'node:crypto';
import { configured, insert, rpc } from './db.js';

export const MAX_ATTEMPTS = 5;
export const WINDOW_MS = 15 * 60 * 1000;
const TABLE = 'energy4e_login_attempts';
const SALT = 'energy4e-dashboard-login-v1';
const MAX_TRACKED_IPS = 10000; // teto do Map: rajada de IPs diferentes não estoura a memória

/** ipHash → instantes (ms) das tentativas ainda dentro da janela, da mais antiga para a mais nova. */
const attempts = new Map();
let warned = false;

const firstValue = (v) => (Array.isArray(v) ? v[0] : v);

/** IP do cliente: 1º valor de x-forwarded-for, senão x-real-ip. `getHeader(nome)` serve para Node e Fetch API. */
export function clientIp(getHeader) {
  const forwarded = String(firstValue(getHeader('x-forwarded-for')) || '').split(',')[0].trim();
  return forwarded || String(firstValue(getHeader('x-real-ip')) || '').trim() || 'desconhecido';
}

export const hashIp = (ip) => createHash('sha256').update(`${SALT}:${ip}`).digest('hex');

export const tooManyAttemptsMessage = (seconds) =>
  `Muitas tentativas. Tente de novo em ${Math.max(1, Math.ceil(seconds / 60))} min.`;

/** Remove do Map as tentativas fora da janela e os IPs que ficaram sem nenhuma. */
function pruneExpired(now) {
  for (const [key, times] of attempts) {
    const recent = times.filter((t) => now - t < WINDOW_MS);
    if (recent.length) attempts.set(key, recent);
    else attempts.delete(key);
  }
}

function warnOnce(err) {
  if (warned) return;
  warned = true;
  console.error('[login] limite só em memória (por instância); Supabase indisponível ou sem a migration 0003:', err.message);
}

/** Confere e registra de uma vez. Devolve os segundos de espera (0 = registrada e liberada). */
function registerInMemory(ipHash, now) {
  pruneExpired(now);
  const times = attempts.get(ipHash) || [];
  if (times.length >= MAX_ATTEMPTS) {
    return Math.max(1, Math.ceil((times.at(-MAX_ATTEMPTS) + WINDOW_MS - now) / 1000));
  }
  if (!attempts.has(ipHash) && attempts.size >= MAX_TRACKED_IPS) attempts.delete(attempts.keys().next().value);
  attempts.set(ipHash, [...times, now]);
  return 0;
}

/** Desfaz o registro de uma tentativa que o banco recusou: insistir durante o bloqueio não o estende. */
function releaseInMemory(ipHash, at) {
  const times = attempts.get(ipHash) || [];
  const index = times.lastIndexOf(at);
  if (index >= 0) attempts.set(ipHash, times.filter((_, i) => i !== index));
}

/**
 * Registra a tentativa antes de conferir a senha. Nunca lança.
 * @returns {Promise<number>} segundos que o IP precisa esperar (0 = pode conferir a senha)
 */
export async function registerLoginAttempt(ipHash, now = Date.now()) {
  const wait = registerInMemory(ipHash, now);
  if (wait > 0 || !configured()) return wait;
  try {
    const seconds = Number(await rpc('energy4e_register_login_attempt', {
      p_ip_hash: ipHash, p_max_attempts: MAX_ATTEMPTS, p_window_seconds: WINDOW_MS / 1000,
    }));
    if (!(seconds > 0)) return 0;
    releaseInMemory(ipHash, now);
    return seconds;
  } catch (err) {
    warnOnce(err);
    return 0;
  }
}

/** Login certo: zera a conta do IP. No banco, a linha de sucesso faz a RPC ignorar o que veio antes dela. Nunca lança. */
export async function recordLoginSuccess(ipHash) {
  attempts.delete(ipHash);
  if (!configured()) return;
  try {
    await insert(TABLE, [{ ip_hash: ipHash, success: true }]);
  } catch (err) {
    warnOnce(err);
  }
}

/** Só para testes. */
export function resetLoginLimitMemory() {
  attempts.clear();
  warned = false;
}
