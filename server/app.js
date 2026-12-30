/**
 * API do assistente de e-mails. Nada é gravado. Com API_KEY, toda rota exige o cabeçalho
 * X-Api-Key.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError, createHttpServer, createRouter, readJson, sendJson } from './http.js';
import { AiError, cost, publicConfig } from './ai.js';
import { LIMITS, check, skeleton } from './checklist.js';
import { LENGTHS, TONES, composeWithAi, reviewWithAi } from './mail-ai.js';
import { changeRatio, diffWords } from './word-diff.js';

const digest = (s) => createHash('sha256').update(String(s)).digest();
const str = (v, max) => String(v ?? '').trim().slice(0, max);

function composeInput(body) {
  const d = {};
  const input = {
    to: str(body.para, 120),
    goal: str(body.objetivo, 2000),
    points: String(body.pontos ?? '')
      .split('\n')
      .map((p) => p.replace(/^\s*[-*•]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 15),
    ask: str(body.pedido, 500),
    deadline: str(body.prazo, 80),
    signature: str(body.assinatura, 300),
    tone: TONES[body.tom] ? body.tom : 'neutro',
    length: LENGTHS[body.tamanho] ? body.tamanho : 'medio',
  };
  if (!input.goal) d.objetivo = 'Diga o objetivo do e-mail (o que você quer que aconteça).';
  if (String(body.objetivo ?? '').length > 2000) d.objetivo = 'Até 2.000 caracteres.';
  if (Object.keys(d).length) throw new HttpError(422, 'validation_failed', 'Confira os campos destacados.', d);
  return input;
}
function draftInput(body) {
  const subject = String(body.assunto ?? '').trim();
  const text = String(body.corpo ?? '');
  const d = {};
  if (subject.length > LIMITS.subject) d.assunto = `Até ${LIMITS.subject} caracteres.`;
  if (!text.trim()) d.corpo = 'Cole ou escreva o e-mail.';
  else if (text.length > LIMITS.body) d.corpo = `Até ${LIMITS.body.toLocaleString('pt-BR')} caracteres.`;
  if (Object.keys(d).length) throw new HttpError(422, 'validation_failed', 'Confira os campos destacados.', d);
  return { subject, body: text, tone: TONES[body.tom] ? body.tom : 'neutro', goal: str(body.objetivo, 500) };
}

export function createMailServer({ ai, apiKey = '', staticDir = null, corsOrigins = [], rateLimit = { limit: 600, windowMs: 60_000 } }) {
  const expected = apiKey ? digest(apiKey) : null;
  const guard = (handler) => async (ctx) => {
    if (expected) {
      const given = ctx.req.headers['x-api-key'];
      if (!given) throw new HttpError(401, 'missing_key', 'Informe a chave de acesso (cabeçalho X-Api-Key).');
      if (!timingSafeEqual(digest(given), expected)) throw new HttpError(401, 'invalid_key', 'Chave de acesso inválida.');
    }
    try {
      return await handler(ctx);
    } catch (err) {
      throw err instanceof AiError ? new HttpError(err.status, err.code, err.message) : err;
    }
  };
  const json = (status, fn) => guard(async (ctx) => sendJson(ctx.res, status, await fn(ctx)));
  const needAi = () => {
    if (!ai.config.configured) throw new HttpError(503, 'not_configured', 'A IA não está configurada. A verificação e o rascunho por estrutura funcionam sem ela; para escrever e revisar com IA, defina IA_PROVEDOR, IA_MODELO e a chave no .env.');
  };
  const abortOnClose = (res) => {
    const ctrl = new AbortController();
    res.on('close', () => !res.writableFinished && ctrl.abort());
    return ctrl.signal;
  };
  const aiInfo = (r) => ({ model: r.model, usage: r.usage, cost: cost(r.usage, ai.config.prices), truncated: r.truncated });

  const router = createRouter()
    .get('/api/config', json(200, () => ({ ai: publicConfig(ai.config), tones: TONES, lengths: LENGTHS, limits: LIMITS, keyRequired: Boolean(expected) })))
    .post(
      '/api/verificar',
      json(200, async ({ req }) => {
        const body = await readJson(req, { limit: 64 * 1024 });
        return check({ subject: String(body.assunto ?? '').slice(0, LIMITS.subject), body: String(body.corpo ?? '').slice(0, LIMITS.body) });
      }),
    )
    .post(
      '/api/estrutura',
      json(200, async ({ req }) => {
        const input = composeInput(await readJson(req, { limit: 64 * 1024 }));
        const bodyText = skeleton(input);
        return { subject: '', body: bodyText, check: check({ subject: '', body: bodyText }) };
      }),
    )
    .post(
      '/api/escrever',
      json(200, async ({ req, res }) => {
        const input = composeInput(await readJson(req, { limit: 64 * 1024 }));
        needAi();
        const r = await composeWithAi(ai, input, { signal: abortOnClose(res) });
        return { subject: r.subject, body: r.body, added: r.added, check: check({ subject: r.subject, body: r.body }), aiInfo: aiInfo(r) };
      }),
    )
    .post(
      '/api/revisar',
      json(200, async ({ req, res }) => {
        const input = draftInput(await readJson(req, { limit: 64 * 1024 }));
        needAi();
        const r = await reviewWithAi(ai, input, { signal: abortOnClose(res) });
        const diff = diffWords(input.body, r.body);
        return {
          subject: r.subject,
          body: r.body,
          changes: r.changes,
          added: r.added,
          diff,
          subjectDiff: diffWords(input.subject, r.subject),
          changed: Math.round(changeRatio(diff) * 100),
          before: check({ subject: input.subject, body: input.body }),
          check: check({ subject: r.subject, body: r.body }),
          aiInfo: aiInfo(r),
        };
      }),
    );

  return createHttpServer({ router, staticDir, corsOrigins, rateLimit });
}
