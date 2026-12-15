// Rota do login com o limite de tentativas: chamadas em paralelo e várias instâncias da função.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PASSWORD = "senha-de-teste-1";
const LIMIT = 5;

type Handler = (request: Request) => Promise<Response>;

/** Cada import com os módulos zerados equivale a uma instância da função na Vercel (memória própria). */
async function newInstance(): Promise<Handler> {
  vi.resetModules();
  return (await import("./route")).POST;
}

function attempt(post: Handler, password: string, ip = "200.1.2.3"): Promise<Response> {
  return post(
    new Request("https://site.teste/api/login", {
      method: "POST",
      headers: { "x-forwarded-for": ip },
      body: JSON.stringify({ password }),
    }),
  );
}

const statuses = async (responses: Promise<Response>[]) => (await Promise.all(responses)).map((r) => r.status);
const countOf = (list: number[], status: number) => list.filter((s) => s === status).length;

interface Row {
  hash: string;
  success: boolean;
}

/** Banco simulado com o contrato da migration 0003: conferir e registrar num passo só; sucesso zera a conta. */
function stubDatabase() {
  const rows: Row[] = [];
  vi.stubEnv("SUPABASE_URL", "https://banco.teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body: unknown = JSON.parse(String(init.body));
    if (url.endsWith("/rpc/energy4e_register_login_attempt")) {
      const { p_ip_hash: hash, p_max_attempts: max } = body as { p_ip_hash: string; p_max_attempts: number };
      const own = rows.filter((row) => row.hash === hash);
      const sinceSuccess = own.slice(own.findLastIndex((row) => row.success) + 1);
      if (sinceSuccess.length >= max) return Response.json(900);
      rows.push({ hash, success: false });
      return Response.json(0);
    }
    rows.push(...(body as { ip_hash: string; success: boolean }[]).map((row) => ({ hash: row.ip_hash, success: row.success })));
    return new Response(null, { status: 201 });
  });
  return rows;
}

beforeEach(() => {
  vi.stubEnv("DASHBOARD_PASSWORD", PASSWORD);
  vi.stubEnv("DASHBOARD_SECRET", "segredo-de-teste-com-32-caracteres");
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/login", () => {
  it("500 tentativas em paralelo: só 5 chegam a conferir a senha", async () => {
    const post = await newInstance();
    const result = await statuses(Array.from({ length: 500 }, (_, i) => attempt(post, `errada-${i}`)));
    expect(countOf(result, 401)).toBe(LIMIT);
    expect(countOf(result, 429)).toBe(500 - LIMIT);
  });

  it("a senha certa escondida no meio da rajada também é barrada depois da 5ª", async () => {
    const post = await newInstance();
    const result = await statuses(Array.from({ length: 50 }, (_, i) => attempt(post, i === 30 ? PASSWORD : `errada-${i}`)));
    expect(countOf(result, 200)).toBe(0);
  });

  it("o limite vale somando todas as instâncias da função", async () => {
    stubDatabase();
    const instances = [await newInstance(), await newInstance(), await newInstance()];
    const result = await statuses(instances.flatMap((post) => Array.from({ length: 40 }, () => attempt(post, "errada"))));
    expect(countOf(result, 401)).toBe(LIMIT);
    expect(countOf(result, 429)).toBe(120 - LIMIT);
  });

  it("login certo zera a conta e devolve o token", async () => {
    stubDatabase();
    const post = await newInstance();
    expect(await statuses(Array.from({ length: LIMIT - 1 }, () => attempt(post, "errada")))).toEqual(Array(LIMIT - 1).fill(401));
    const ok = await attempt(post, PASSWORD);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ token: expect.stringMatching(/^\d+\.[\w-]+$/) });
    expect(await statuses(Array.from({ length: LIMIT }, () => attempt(post, "errada")))).toEqual(Array(LIMIT).fill(401));
  });

  it("429 traz Retry-After e não bloqueia outro IP", async () => {
    const post = await newInstance();
    await statuses(Array.from({ length: LIMIT }, () => attempt(post, "errada")));
    const blocked = await attempt(post, PASSWORD);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await attempt(post, PASSWORD, "200.9.9.9")).status).toBe(200);
  });

  it("quem acerta a senha nunca é bloqueado pelos próprios acessos", async () => {
    const rows = stubDatabase();
    const post = await newInstance();
    for (let i = 0; i < LIMIT * 2; i++) expect((await attempt(post, PASSWORD)).status).toBe(200);
    expect(rows.filter((row) => row.success)).toHaveLength(LIMIT * 2);
  });

  it("sem a migration 0003 o login funciona e o limite em memória continua valendo", async () => {
    vi.stubEnv("SUPABASE_URL", "https://banco.teste");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("/rpc/")
        ? Response.json({ code: "PGRST202", message: "Could not find the function" }, { status: 404 })
        : new Response(null, { status: 201 }),
    );
    const post = await newInstance();
    expect((await attempt(post, PASSWORD)).status).toBe(200);
    const result = await statuses(Array.from({ length: 100 }, () => attempt(post, "errada", "200.7.7.7")));
    expect(countOf(result, 401)).toBe(LIMIT);
  });
});
