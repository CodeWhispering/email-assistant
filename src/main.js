import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/literata/400.css';
import '@fontsource/literata/600.css';
import './style.css';
import { $, $$, fill, h, toast } from './dom.js';
import { api, clearErrors, setKey, showErrors } from './api.js';

const S = { config: null, timer: null, seq: 0, review: null };
const SEV = { alto: 'corrija', medio: 'atenção', dica: 'dica' };
const EXAMPLE = {
  assunto: 'Dúvida',
  corpo: `oi

CONFORME JÁ INFORMADO ANTERIORMENTE, o pedido 4821 das cadeiras ainda não chegou e o prazo combinado era dia 10/12. Desculpe incomodar, só uma dúvida, mas vocês conseguem me dizer o que aconteceu e se tem alguma previsão de entrega porque a gente precisa das cadeiras pro evento e não dá pra ficar esperando sem saber nada.

Segue em anexo a nota fiscal.

[seu nome]`,
};
const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* armazenamento indisponível: só não lembra */
    }
  },
};

async function boot() {
  try {
    S.config = await api('/config');
    const a = S.config.ai;
    fill($('#status'), a.configured ? h('span', {}, 'IA: ', h('code', {}, a.model), a.demo ? ' (teste)' : '') : h('span', { class: 'muted' }, 'IA não configurada: verificação e estrutura funcionam'));
    for (const sel of $$('.tone-select')) fill(sel, Object.entries(S.config.tones).map(([k, v]) => h('option', { value: k, selected: k === 'neutro' }, v)));
    fill($('#w-length'), Object.entries(S.config.lengths).map(([k, v]) => h('option', { value: k, selected: k === 'medio' }, v)));
    $('#review-btn').disabled = !a.configured;
    $('#write-btn').disabled = !a.configured;
    const hint = 'Configure a IA no .env para usar (veja o README).';
    $('#review-hint').textContent = a.configured ? 'A IA não pode acrescentar fatos; se acrescentar, você é avisado.' : hint;
    $('#write-hint').textContent = a.configured ? '' : hint;
    $('#w-signature').value = store.get('email:assinatura') ?? '';
    document.body.dataset.state = 'pronto';
  } catch (err) {
    if (err.status !== 401) toast(err.message);
  }
}
$('#keybar').addEventListener('submit', (e) => {
  e.preventDefault();
  setKey($('#key').value.trim());
  $('#keybar').hidden = true;
  boot();
});
for (const tab of $$('.tab')) {
  tab.addEventListener('click', () => {
    for (const t of $$('.tab')) {
      t.setAttribute('aria-selected', String(t === tab));
      $(`#${t.getAttribute('aria-controls')}`).hidden = t !== tab;
    }
  });
}

// ------------------------------------------------------------------ verificação
function issuesView(list, { textarea = null, subjectInput = null } = {}) {
  if (!list.length) return h('li', { class: 'ok' }, '✓ Nada a apontar: assunto, saudação, pedido e tom estão em ordem.');
  return list.map((it) =>
    h(
      'li',
      { class: `issue sev--${it.severity}` },
      h('span', { class: 'sev' }, SEV[it.severity]),
      h('span', { class: 'issue__msg' }, it.message),
      (it.start != null && textarea) || (it.field === 'assunto' && subjectInput)
        ? h('button', { type: 'button', class: 'link small', onclick: () => (it.field === 'assunto' ? subjectInput.focus() : (textarea.focus(), textarea.setSelectionRange(it.start, it.end))) }, 'mostrar')
        : null,
    ),
  );
}
const statsText = (s) => `${s.words} palavras · ${s.paragraphs} parágrafo${s.paragraphs === 1 ? '' : 's'} · leitura de ~${s.readingSeconds < 60 ? `${s.readingSeconds} s` : `${Math.round(s.readingSeconds / 60)} min`}`;

function liveCheck() {
  clearTimeout(S.timer);
  S.timer = setTimeout(async () => {
    const seq = ++S.seq;
    let r;
    try {
      r = await api('/verificar', { method: 'POST', body: { assunto: $('#r-subject').value, corpo: $('#r-body').value } });
    } catch {
      return; // a verificação é só um auxílio: sem conexão, tenta de novo na próxima digitação
    }
    if (seq !== S.seq) return;
    $('#r-stats').textContent = $('#r-body').value.trim() ? statsText(r.stats) : '';
    fill($('#r-issues'), $('#r-body').value.trim() || $('#r-subject').value.trim() ? issuesView(r.issues, { textarea: $('#r-body'), subjectInput: $('#r-subject') }) : h('li', { class: 'muted' }, 'Escreva ou cole um e-mail: a verificação acontece aqui, sem IA, enquanto você digita.'));
  }, 250);
}
$('#r-subject').addEventListener('input', liveCheck);
$('#r-body').addEventListener('input', liveCheck);
$('#example').addEventListener('click', () => {
  $('#r-subject').value = EXAMPLE.assunto;
  $('#r-body').value = EXAMPLE.corpo;
  liveCheck();
});

// ------------------------------------------------------------------ revisar
function diffView(parts) {
  return parts.map((p) => (p.op === 'equal' ? p.text : h(p.op === 'add' ? 'ins' : 'del', {}, p.text)));
}
function addedView(added) {
  if (!added.length) return null;
  return h('p', { class: 'alert' }, h('strong', {}, 'Dados que não estavam no seu texto: '), added.map((a, i) => [i ? ', ' : '', h('code', {}, a)]), '. Confira antes de enviar: a IA foi instruída a não inventar, mas pode errar.');
}
function actions(getSubject, getBody, extra = []) {
  return h(
    'div',
    { class: 'row actions' },
    h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => copy(`${getSubject() ? `Assunto: ${getSubject()}\n\n` : ''}${getBody()}`) }, 'Copiar'),
    h('a', { class: 'btn btn--ghost btn--sm', href: '#', onclick: (e) => openMail(e, getSubject(), getBody()) }, 'Abrir no e-mail'),
    ...extra,
  );
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copiado.');
  } catch {
    toast('Não deu para copiar: selecione e copie manualmente.');
  }
}
function openMail(e, subject, body) {
  e.preventDefault();
  const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (url.length > 1900) return toast('Texto longo demais para abrir direto no e-mail: use Copiar.');
  window.location.href = url;
}

$('#review-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  clearErrors(form);
  $('#review-btn').disabled = true;
  const box = $('#review-result');
  box.hidden = false;
  fill(box, h('p', { class: 'muted pulse' }, 'A IA está revisando…'));
  try {
    const r = await api('/revisar', { method: 'POST', body: { assunto: form.elements.assunto.value, corpo: form.elements.corpo.value, tom: form.elements.tom.value, objetivo: form.elements.objetivo.value } });
    S.review = r;
    renderReview('diff');
  } catch (err) {
    showErrors(form, err);
    box.hidden = true;
  } finally {
    $('#review-btn').disabled = !S.config.ai.configured;
  }
});
function renderReview(mode) {
  const r = S.review;
  const before = r.before.issues.length;
  const after = r.check.issues.length;
  fill(
    $('#review-result'),
    h('div', { class: 'card__head' }, h('h2', { class: 'h' }, 'Versão revisada'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Ver' }, [['diff', 'O que mudou'], ['final', 'Texto final']].map(([k, label]) => h('button', { type: 'button', class: 'seg__btn', 'aria-pressed': String(mode === k), onclick: () => renderReview(k) }, label)))),
    h('p', { class: 'small muted' }, `${r.changed}% das palavras mudaram · avisos da verificação: ${before} → ${after}`),
    addedView(r.added),
    mode === 'diff'
      ? h('div', { class: 'mail' }, h('p', { class: 'mail__subject' }, h('span', { class: 'muted' }, 'Assunto: '), diffView(r.subjectDiff)), h('div', { class: 'mail__body' }, diffView(r.diff)))
      : h('div', { class: 'mail' }, h('p', { class: 'mail__subject' }, h('span', { class: 'muted' }, 'Assunto: '), r.subject), h('div', { class: 'mail__body' }, r.body)),
    r.changes.length ? h('details', { class: 'changes', open: true }, h('summary', { class: 'small' }, `${r.changes.length} mudança${r.changes.length > 1 ? 's' : ''} explicada${r.changes.length > 1 ? 's' : ''}`), h('ul', {}, r.changes.map((c) => h('li', {}, h('strong', {}, c.what), c.why ? ` — ${c.why}` : '')))) : null,
    r.check.issues.length ? h('details', { class: 'changes' }, h('summary', { class: 'small' }, `Ainda falta: ${after} aviso${after > 1 ? 's' : ''}`), h('ul', { class: 'issues' }, issuesView(r.check.issues))) : null,
    actions(() => r.subject, () => r.body, [
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => ((($('#r-subject').value = r.subject), ($('#r-body').value = r.body)), liveCheck(), toast('A versão revisada virou o rascunho.')) }, 'Usar como rascunho'),
    ]),
    h('p', { class: 'muted small mono' }, `${r.aiInfo.model} · ${r.aiInfo.usage.input}+${r.aiInfo.usage.output} tokens${r.aiInfo.cost != null ? ` · US$ ${r.aiInfo.cost.toFixed(4)}` : ''}`),
  );
}

// ------------------------------------------------------------------ escrever
const writeBody = () => {
  const f = $('#write-form').elements;
  store.set('email:assinatura', f.assinatura.value);
  return { para: f.para.value, objetivo: f.objetivo.value, pontos: f.pontos.value, pedido: f.pedido.value, prazo: f.prazo.value, tom: f.tom.value, tamanho: f.tamanho.value, assinatura: f.assinatura.value };
};
$('#write-form').addEventListener('submit', (e) => {
  e.preventDefault();
  write('/escrever');
});
$('#skeleton-btn').addEventListener('click', () => write('/estrutura'));

async function write(path) {
  const form = $('#write-form');
  clearErrors(form);
  const ai = path === '/escrever';
  if (ai) fill($('#write-result'), h('p', { class: 'muted pulse' }, 'A IA está escrevendo…'));
  try {
    const r = await api(path, { method: 'POST', body: writeBody() });
    renderWritten(r, ai);
  } catch (err) {
    showErrors(form, err);
    if (ai) fill($('#write-result'), h('p', { class: 'muted' }, 'Não foi possível escrever agora.'));
  }
}
function renderWritten(r, ai) {
  const subject = h('input', { class: 'w-subject', value: r.subject, placeholder: ai ? '' : 'Escreva o assunto', 'aria-label': 'Assunto' });
  const body = h('textarea', { class: 'w-body', rows: 14, 'aria-label': 'Texto do e-mail' });
  body.value = r.body;
  const issues = h('ul', { class: 'issues' }, issuesView(r.check.issues, { textarea: body, subjectInput: subject }));
  const recheck = async () => {
    const c = await api('/verificar', { method: 'POST', body: { assunto: subject.value, corpo: body.value } }).catch(() => null);
    if (c) fill(issues, issuesView(c.issues, { textarea: body, subjectInput: subject }));
  };
  subject.addEventListener('change', recheck);
  body.addEventListener('change', recheck);
  fill(
    $('#write-result'),
    h('div', { class: 'card__head' }, h('h2', { class: 'h' }, ai ? 'Escrito pela IA' : 'Rascunho por estrutura'), h('span', { class: 'small muted' }, 'pode editar aqui')),
    ai ? addedView(r.added) : null,
    h('label', {}, 'Assunto', subject),
    h('label', {}, 'Texto', body),
    actions(() => subject.value, () => body.value, [
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => ((($('#r-subject').value = subject.value), ($('#r-body').value = body.value)), liveCheck(), $('#t-review').click()) }, 'Revisar este'),
    ]),
    h('h3', { class: 'h sub' }, 'Antes de enviar'),
    issues,
    r.aiInfo ? h('p', { class: 'muted small mono' }, `${r.aiInfo.model} · ${r.aiInfo.usage.input}+${r.aiInfo.usage.output} tokens${r.aiInfo.cost != null ? ` · US$ ${r.aiInfo.cost.toFixed(4)}` : ''}`) : null,
  );
}

boot();
