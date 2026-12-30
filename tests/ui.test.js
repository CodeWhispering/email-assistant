// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnTestServer } from './helpers/spawn-server.js';

const nodeFetch = globalThis.fetch;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const text = (el) => (typeof el === 'string' ? $(el) : el)?.textContent.replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = fn();
      if (v) return v;
    } catch {}
    if (Date.now() > end) throw new Error('tempo esgotado');
    await new Promise((r) => setTimeout(r, 20));
  }
};
const submit = (f) => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
let server;

beforeAll(async () => {
  server = await spawnTestServer(path.resolve(__dirname, 'helpers/test-server.mjs'));
  globalThis.fetch = (u, o) => nodeFetch(server.base + u, o);
  document.documentElement.innerHTML = readFileSync(path.resolve(__dirname, '../index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/, '');
  await import('../src/main.js');
  await until(() => document.body.dataset.state === 'pronto');
});
afterAll(async () => {
  await new Promise((r) => setTimeout(r, 500));
  globalThis.fetch = nodeFetch;
  await server?.stop();
});

describe('interface', () => {
  it('exemplo: avisos ao digitar, do mais grave para o mais leve; "mostrar" seleciona o trecho', async () => {
    $('#example').click();
    await until(() => $$('#r-issues .issue').length >= 6);
    expect(text($('#r-issues .issue .sev'))).toBe('corrija');
    expect(text('#r-stats')).toMatch(/^\d+ palavras · 4 parágrafos/);
    const marker = $$('#r-issues .issue').find((li) => text(li).includes('Marcador esquecido'));
    marker.querySelector('.link').click();
    const ta = $('#r-body');
    expect(ta.value.slice(ta.selectionStart, ta.selectionEnd)).toBe('[seu nome]');
  });

  it('revisar com a IA: diferença, mudanças explicadas e avisos que sobraram', async () => {
    submit($('#review-form'));
    await until(() => $('#review-result .mail'));
    expect($$('#review-result ins').length).toBeGreaterThan(0);
    expect($$('#review-result del').length).toBeGreaterThan(0);
    expect(text('#review-result .changes')).toContain('Tom mais neutro');
    expect(text('#review-result')).toMatch(/avisos da verificação: \d+ → 1/);
    $$('#review-result .seg__btn')[1].click();
    expect($('#review-result ins')).toBeNull();
    expect(text('#review-result .mail__subject')).toBe('Assunto: Pedido 4821 – nova previsão de entrega');
    $$('#review-result .btn').find((b) => text(b) === 'Usar como rascunho').click();
    expect($('#r-subject').value).toBe('Pedido 4821 – nova previsão de entrega');
  });

  it('escrever sem IA: rascunho por estrutura, editável e verificado', async () => {
    $('#t-write').click();
    const f = $('#write-form').elements;
    f.para.value = 'Marina';
    f.objetivo.value = 'Quero confirmar a reunião';
    f.pedido.value = 'Você confirma o horário';
    f.prazo.value = 'amanhã';
    $('#skeleton-btn').click();
    await until(() => $('#write-result .w-body'));
    expect($('#write-result .w-body').value).toBe('Olá, Marina,\n\nQuero confirmar a reunião.\n\nVocê confirma o horário até amanhã?\n\nObrigado,');
    expect(text('#write-result .issues')).toContain('Sem assunto');
  });

  it('erro por campo quando falta o objetivo', async () => {
    $('#write-form').elements.objetivo.value = '';
    submit($('#write-form'));
    await until(() => text('#write-form .field__err')?.startsWith('Diga o objetivo'));
  });
});
