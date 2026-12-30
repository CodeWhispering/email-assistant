import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiConfigFromEnv, createAi } from '../server/ai.js';
import { createMailServer } from '../server/app.js';
import { startMockAi } from './helpers/mock-ai.js';

const KEY = 'chave-de-acesso-emails';
let mock, server, base, offServer, offBase;
let plan = () => ({ text: JSON.stringify({ assunto: 'Pedido 4821 atrasado – previsão?', corpo: 'Olá,\n\nO pedido 4821 não chegou. Vocês podem informar a nova data até sexta?\n\nObrigado,\nLuiz', mudancas: [{ o_que: 'Assunto específico', por_que: 'Dúvida era vago' }] }) });
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const call = (b, path, body, key = KEY) => fetch(b + path, { method: body ? 'POST' : 'GET', headers: { ...(key ? { 'X-Api-Key': key } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

beforeAll(async () => {
  mock = await startMockAi((c) => plan(c));
  server = createMailServer({ ai: createAi(mock.config('openai'), { retries: 0 }), apiKey: KEY, rateLimit: { limit: 10_000, windowMs: 60_000 } });
  base = await listen(server);
  offServer = createMailServer({ ai: createAi(aiConfigFromEnv({})) });
  offBase = await listen(offServer);
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await new Promise((r) => offServer.close(r));
  await mock.close();
});

describe('API', () => {
  it('chave e config', async () => {
    expect((await call(base, '/api/config', null, '')).status).toBe(401);
    const c = await (await call(base, '/api/config')).json();
    expect(Object.keys(c.tones)).toEqual(['formal', 'neutro', 'cordial', 'direto']);
    expect(c.ai).not.toHaveProperty('key');
  });

  it('sem IA: verificar e montar estrutura funcionam; escrever e revisar explicam o que falta', async () => {
    const v = await (await call(offBase, '/api/verificar', { assunto: '', corpo: 'oi' })).json();
    expect(v.issues.map((i) => i.id)).toContain('assunto_vazio');
    const s = await (await call(offBase, '/api/estrutura', { para: 'Ana', objetivo: 'Pedir o relatório', pedido: 'Pode me enviar', prazo: 'sexta' })).json();
    expect(s.body).toBe('Olá, Ana,\n\nPedir o relatório.\n\nPode me enviar até sexta?\n\nObrigado,');
    const bad = await call(offBase, '/api/estrutura', { para: 'Ana' });
    expect((await bad.json()).error.details.objetivo).toMatch(/objetivo/);
    const w = await call(offBase, '/api/escrever', { objetivo: 'x' });
    expect([w.status, (await w.json()).error.code]).toEqual([503, 'not_configured']);
    const r = await call(offBase, '/api/revisar', { corpo: ' ' });
    expect((await r.json()).error.details.corpo).toBe('Cole ou escreva o e-mail.');
  });

  it('revisar: diferença, mudanças, avisos antes e depois', async () => {
    const r = await (await call(base, '/api/revisar', { assunto: 'Dúvida', corpo: 'oi\nO PEDIDO 4821 NÃO CHEGOU!!', tom: 'neutro' })).json();
    expect(r.subject).toBe('Pedido 4821 atrasado – previsão?');
    expect(r.diff.some((p) => p.op === 'add')).toBe(true);
    expect(r.subjectDiff).toEqual([{ op: 'del', text: 'Dúvida' }, { op: 'add', text: 'Pedido 4821 atrasado – previsão?' }]);
    expect(r.before.issues.length).toBeGreaterThan(r.check.issues.length);
    expect(r.check.issues).toEqual([]);
    expect(r.added).toEqual([]);
    expect(r.changed).toBeGreaterThan(50);
  });

  it('escrever: o que a IA acrescentou vem marcado', async () => {
    plan = () => ({ text: JSON.stringify({ assunto: 'Relatório de novembro', corpo: 'Olá, Ana,\nPode me enviar o relatório até sexta às 18h?\nObrigado,' }) });
    const r = await (await call(base, '/api/escrever', { para: 'Ana', objetivo: 'Pedir o relatório de novembro', prazo: 'sexta' })).json();
    expect(r.added).toEqual(['18h']);
    expect(r.check.issues).toEqual([]);
  });
});
