// Limite de tentativas do login do /dashboard (src/server/analytics/rate-limit.js): memória e banco simulado.
// A trava do banco de verdade fica na migration 0003; a rota inteira é testada em src/app/api/login/route.test.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  MAX_ATTEMPTS, WINDOW_MS, clientIp, hashIp, recordLoginSuccess, registerLoginAttempt, resetLoginLimitMemory, tooManyAttemptsMessage,
} from '../rate-limit.js';

const NOW = Date.parse('2026-12-15T15:00:00Z');
const headers = (h) => (name) => h[name];

beforeEach(() => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  resetLoginLimitMemory();
});

test('IP vem do 1º valor de x-forwarded-for, senão de x-real-ip', () => {
  assert.equal(clientIp(headers({ 'x-forwarded-for': '200.1.2.3, 10.0.0.1', 'x-real-ip': '9.9.9.9' })), '200.1.2.3');
  assert.equal(clientIp(headers({ 'x-real-ip': ' 9.9.9.9 ' })), '9.9.9.9');
  assert.equal(clientIp(headers({ 'x-forwarded-for': ['1.1.1.1, 2.2.2.2'] })), '1.1.1.1');
  assert.equal(clientIp(headers({})), 'desconhecido');
});

test('hash do IP é sha256 hex e não contém o IP', () => {
  const h = hashIp('200.1.2.3');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, hashIp('200.1.2.3'));
  assert.notEqual(h, hashIp('200.1.2.4'));
});

test(`libera ${MAX_ATTEMPTS} tentativas na janela e informa o Retry-After`, async () => {
  const ip = hashIp('200.1.2.3');
  for (let i = 0; i < MAX_ATTEMPTS; i++) assert.equal(await registerLoginAttempt(ip, NOW + i * 1000), 0, `tentativa ${i + 1}`);
  assert.equal(await registerLoginAttempt(ip, NOW + MAX_ATTEMPTS * 1000), (WINDOW_MS - MAX_ATTEMPTS * 1000) / 1000);
  assert.equal(await registerLoginAttempt(hashIp('200.1.2.4'), NOW), 0, 'outro IP segue liberado');
});

test('500 chamadas simultâneas: só as vagas do limite passam', async () => {
  const ip = hashIp('200.1.2.3');
  const waits = await Promise.all(Array.from({ length: 500 }, () => registerLoginAttempt(ip, NOW)));
  assert.equal(waits.filter((w) => w === 0).length, MAX_ATTEMPTS);
});

test('tentativa bloqueada não estende o bloqueio; a vaga abre quando a mais antiga sai da janela', async () => {
  const ip = hashIp('200.1.2.3');
  for (let i = 0; i < MAX_ATTEMPTS; i++) await registerLoginAttempt(ip, NOW + i * 1000);
  for (let i = 0; i < 20; i++) assert.ok((await registerLoginAttempt(ip, NOW + WINDOW_MS - 1)) > 0);
  assert.equal(await registerLoginAttempt(ip, NOW + WINDOW_MS), 0);
  assert.ok((await registerLoginAttempt(ip, NOW + WINDOW_MS)) > 0, 'só uma vaga abriu');
});

test('login certo zera a conta do IP', async () => {
  const ip = hashIp('200.1.2.3');
  for (let i = 0; i < MAX_ATTEMPTS; i++) await registerLoginAttempt(ip, NOW);
  await recordLoginSuccess(ip);
  assert.equal(await registerLoginAttempt(ip, NOW), 0);
});

test('com banco: registra pela RPC, respeita o bloqueio dele e grava o login certo', async (t) => {
  process.env.SUPABASE_URL = 'https://banco.teste';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-de-teste';
  const calls = [];
  let answer = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) });
    return url.includes('/rpc/') ? Response.json(answer) : new Response(null, { status: 201 });
  });
  const ip = hashIp('200.1.2.3');
  assert.equal(await registerLoginAttempt(ip, NOW), 0);
  assert.deepEqual(calls[0], {
    url: 'https://banco.teste/rest/v1/rpc/energy4e_register_login_attempt', method: 'POST',
    body: { p_ip_hash: ip, p_max_attempts: MAX_ATTEMPTS, p_window_seconds: 900 },
  });
  answer = 600; // outra instância da Vercel já gastou as vagas
  for (let i = 0; i < 10; i++) assert.equal(await registerLoginAttempt(ip, NOW), 600);
  await recordLoginSuccess(ip);
  assert.deepEqual(calls.at(-1), { url: 'https://banco.teste/rest/v1/energy4e_login_attempts', method: 'POST', body: [{ ip_hash: ip, success: true }] });
});

test('banco fora do ar: o limite em memória continua valendo', async (t) => {
  process.env.SUPABASE_URL = 'https://banco.teste';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-de-teste';
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('sem rede'); });
  t.mock.method(console, 'error', () => {});
  const ip = hashIp('200.1.2.3');
  const waits = await Promise.all(Array.from({ length: 50 }, () => registerLoginAttempt(ip, NOW)));
  assert.equal(waits.filter((w) => w === 0).length, MAX_ATTEMPTS);
});

test('mensagem do 429 em minutos, sem revelar nada da senha', () => {
  assert.equal(tooManyAttemptsMessage(900), 'Muitas tentativas. Tente de novo em 15 min.');
  assert.equal(tooManyAttemptsMessage(5), 'Muitas tentativas. Tente de novo em 1 min.');
});
