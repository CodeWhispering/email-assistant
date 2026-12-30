import { describe, expect, it } from 'vitest';
import { check, skeleton } from '../server/checklist.js';
import { changeRatio, diffWords, tokens } from '../server/word-diff.js';

const ids = (r) => r.issues.map((i) => i.id);

describe('verificação local', () => {
  it('e-mail bem escrito: nada a apontar', () => {
    const r = check({ subject: 'Orçamento da reforma – resposta até sexta', body: 'Olá, Marina,\n\nEnviei o orçamento da reforma ontem. Você pode aprovar até sexta-feira?\n\nObrigado,\nLuiz' });
    expect(r.issues).toEqual([]);
    expect(r.stats).toMatchObject({ words: 15, paragraphs: 3 });
  });

  it('acentos não atrapalham (Olá, até, amanhã)', () => {
    expect(ids(check({ subject: 'Reunião de amanhã', body: 'Olá, Ana,\nVocê confirma até amanhã?\nAté mais,\nLuiz' }))).toEqual([]);
  });

  it('assunto vazio, vago, em maiúsculas e longo', () => {
    expect(ids(check({ subject: '', body: 'Olá,\nok.\nObrigado' }))).toContain('assunto_vazio');
    expect(ids(check({ subject: 'Re: Dúvida', body: 'Olá,\nok.\nObrigado' }))).toContain('assunto_vago');
    expect(ids(check({ subject: 'PAGAMENTO ATRASADO', body: 'Olá,\nok.\nObrigado' }))).toContain('assunto_caps');
    expect(ids(check({ subject: 'x'.repeat(80), body: 'Olá,\nok.\nObrigado' }))).toContain('assunto_longo');
  });

  it('pedido sem prazo, anexo citado e marcador esquecido, com a posição', () => {
    const body = 'Olá,\n\nVocê pode revisar o contrato? Segue em anexo.\n\nObrigado,\n[seu nome]';
    const r = check({ subject: 'Contrato para revisão', body });
    const by = Object.fromEntries(r.issues.map((i) => [i.id, i]));
    expect(Object.keys(by).sort()).toEqual(['anexo', 'marcador', 'pedido_sem_prazo']);
    expect(body.slice(by.marcador.start, by.marcador.end)).toBe('[seu nome]');
    expect(body.slice(by.anexo.start, by.anexo.end)).toBe('em anexo');
    expect(body.slice(by.pedido_sem_prazo.start, by.pedido_sem_prazo.end)).toBe('Você pode revisar o contrato?');
    expect(r.issues[0].severity).toBe('alto'); // o mais grave primeiro
  });

  it('tom: irritado, maiúsculas, exclamações e desculpas demais', () => {
    const r = check({ subject: 'Pedido 4821', body: 'Oi,\nConforme já informado anteriormente, o pedido NÃO CHEGOU AINDA!! Desculpe incomodar, só uma dúvida: tem previsão até sexta?\nObrigado' });
    expect(ids(r)).toEqual(expect.arrayContaining(['tom_irritado', 'maiusculas', 'exclamacoes', 'desculpas']));
  });

  it('frase longa, parágrafo longo e sem pedido', () => {
    const long = Array.from({ length: 40 }, (_, i) => `palavra${i}`).join(' ');
    expect(ids(check({ subject: 'Relatório', body: `Olá,\n${long}.\nObrigado` }))).toEqual(expect.arrayContaining(['frase_longa', 'sem_pedido']));
    const para = Array.from({ length: 12 }, () => 'Isto é uma frase curta com algumas palavras.').join(' ');
    expect(ids(check({ subject: 'Relatório', body: `Olá,\n\n${para}\n\nObrigado` }))).toContain('paragrafo_longo');
  });

  it('rascunho por estrutura usa só o que foi escrito', () => {
    expect(skeleton({ to: 'Marina', goal: 'Quero confirmar a reunião', points: ['Pauta: cronograma', ' '], ask: 'Você pode confirmar o horário', deadline: 'quinta', signature: 'Luiz' })).toBe('Olá, Marina,\n\nQuero confirmar a reunião.\n\n- Pauta: cronograma\n\nVocê pode confirmar o horário até quinta?\n\nObrigado,\nLuiz');
    expect(skeleton({ goal: 'Segue o relatório.' })).toBe('Olá,\n\nSegue o relatório.\n\nObrigado,');
  });
});

describe('diferença palavra a palavra', () => {
  it('marca só o que mudou e preserva espaços e quebras', () => {
    const d = diffWords('Oi, preciso do relatorio ate sexta.', 'Olá, preciso do relatório até sexta.');
    expect(d).toEqual([
      { op: 'del', text: 'Oi' },
      { op: 'add', text: 'Olá' },
      { op: 'equal', text: ', preciso do ' },
      { op: 'del', text: 'relatorio' },
      { op: 'add', text: 'relatório' },
      { op: 'equal', text: ' ' },
      { op: 'del', text: 'ate' },
      { op: 'add', text: 'até' },
      { op: 'equal', text: ' sexta.' },
    ]);
    expect(changeRatio(d)).toBeCloseTo(6 / 9, 5); // 6 palavras mudadas de 9 contadas
    expect(diffWords('a\n\nb', 'a\n\nb')).toEqual([{ op: 'equal', text: 'a\n\nb' }]);
    expect(tokens('São 2 itens!')).toEqual(['São', ' ', '2', ' ', 'itens', '!']);
  });
});
