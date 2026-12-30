import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAi } from '../server/ai.js';
import { buildComposePrompt, buildReviewPrompt, composeWithAi, newFacts, parseAnswer, reviewWithAi } from '../server/mail-ai.js';
import { startMockAi } from './helpers/mock-ai.js';

let mock;
let plan;
beforeAll(async () => {
  mock = await startMockAi((c) => plan(c));
});
afterAll(() => mock.close());
const input = { to: 'Marina', goal: 'Confirmar a reunião', points: ['Pauta: cronograma'], ask: 'Confirma quinta?', deadline: 'amanhã', signature: 'Luiz', tone: 'cordial', length: 'curto' };

describe('IA', () => {
  it('prompts: regras contra inventar e material entre marcadores', () => {
    const c = buildComposePrompt(input);
    expect(c.system).toMatch(/NÃO acrescente fatos/);
    expect(c.messages[0].content).toMatch(/^Tom: cordial e próximo\. Tamanho: curto \(até 80 palavras\)\.\n\n<dados>\nPara: Marina\nObjetivo: Confirmar a reunião\nPontos que precisam estar no e-mail:\n- Pauta: cronograma/);
    const r = buildReviewPrompt({ subject: '', body: 'oi', tone: 'formal', goal: '' });
    expect(r.messages[0].content).toBe('Tom desejado: formal.\n\n<rascunho>\nAssunto: (sem assunto)\n\noi\n</rascunho>');
  });

  it('dados novos: números, horários, valores, e-mails e links que não estavam na entrada', () => {
    expect(newFacts('reunião quinta 15h', 'Reunião quinta às 15h, sala 3, R$ 50,00, ver https://exemplo.dev/a e ana@example.com [data]')).toEqual(['https://exemplo.dev/a', 'ana@example.com', '3', 'R$50,00']);
    expect(newFacts('pedido 4821 de 10/12', 'O pedido 4821, previsto para 10/12, atrasou.')).toEqual([]);
  });

  it('lê a resposta (assunto sem "Assunto:", mudanças) e recusa corpo vazio', () => {
    expect(parseAnswer('{"assunto": "Assunto: Reunião", "corpo": "Olá"}')).toEqual({ subject: 'Reunião', body: 'Olá', changes: [] });
    expect(parseAnswer('{"assunto": "a", "corpo": "b", "mudancas": [{"o_que": "Saudação", "por_que": "Faltava"}, {"x": 1}]}', { review: true }).changes).toEqual([{ what: 'Saudação', why: 'Faltava' }]);
    expect(() => parseAnswer('{"assunto": "a"}')).toThrow(/corpo/);
  });

  it('escrever e revisar, com alerta do que a IA acrescentou', async () => {
    const ai = createAi(mock.config('anthropic'), { retries: 0 });
    plan = () => ({ text: JSON.stringify({ assunto: 'Reunião de quinta', corpo: 'Olá, Marina,\nConfirma quinta às 15h? Responda até amanhã.\nObrigado,\nLuiz' }) });
    const c = await composeWithAi(ai, input);
    expect(c.added).toEqual(['15h']);
    let n = 0;
    plan = () => (++n === 1 ? { text: 'Aqui está o e-mail revisado: Olá...' } : { text: JSON.stringify({ assunto: 'Pedido 4821 atrasado', corpo: 'Olá,\nO pedido 4821 não chegou.', mudancas: [{ o_que: 'Tom', por_que: 'Menos agressivo' }] }) });
    const r = await reviewWithAi(ai, { subject: 'Dúvida', body: 'oi\nO PEDIDO 4821 NÃO CHEGOU!!', tone: 'neutro', goal: '' });
    expect(r).toMatchObject({ subject: 'Pedido 4821 atrasado', added: [], changes: [{ what: 'Tom' }] });
    expect(n).toBe(2);
  });
});
