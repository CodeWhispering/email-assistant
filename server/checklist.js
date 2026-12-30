/**
 * Verificação local de um e-mail, sem IA: o que costuma dar problema antes de enviar.
 * Cada aviso diz o motivo e, quando faz sentido, a posição no texto para destacar.
 */
/** \b que entende acentos (o \b comum do JavaScript acha que "á" não é letra). */
const B = '(?:(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_])|(?<=[\\p{L}\\p{N}_])(?![\\p{L}\\p{N}_]))';
const W = (re) => new RegExp(re.source.replaceAll('\\b', B), re.flags.includes('u') ? re.flags : `${re.flags}u`);
const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const GREETINGS = W(/^(?:ol[aá]|oi|bom dia|boa tarde|boa noite|prezad[oa]s?|caro|cara|car[oa]s|senhor|senhora|sr\.?|sra\.?|ilm[oa]\.?|querid[oa]|pessoal|time|equipe|hello|hi|dear)\b/i);
const CLOSINGS = W(/\b(?:atenciosamente|att\.?|abra[cç]os?|abs\.?|obrigad[oa]|grat[oa]|cordialmente|sauda[cç][oõ]es|at[eé] mais|at[eé] logo|fico [aà] disposi[cç][aã]o|um abra[cç]o|best regards|regards|thanks)\b/i);
const VAGUE_SUBJECTS = ['duvida', 'urgente', 'importante', 'oi', 'ola', 'assunto', 'sem assunto', 're', 'fw', 'fwd', 'pergunta', 'ajuda', 'teste', 'info', 'informacao', 'retorno', 'contato'];
const REQUEST = W(/\b(?:poderia|podem|pode|consegue|conseguem|preciso|precisamos|gostaria|solicito|solicitamos|peço|pe[cç]o|favor|aguardo|me envie|me envia|envie|confirme|confirmar|responda|retorne)\b|\?/i);
const DEADLINE = W(/\b(?:at[eé]|prazo|hoje|amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|semana|m[eê]s|\d{1,2}\/\d{1,2}|\d{1,2} de [a-zç]+|\d{1,2}h\b|urgente|o quanto antes|assim que poss[ií]vel|asap)\b/i);
const ATTACH = W(/\b(?:em anexo|anexo|anexei|anexad[oa]s?|segue[m]? (?:o|a|os|as)? ?(?:arquivo|planilha|documento|relat[oó]rio|contrato|proposta|pdf))\b/i);
const PLACEHOLDER = W(/\[[^\]\n]{1,30}\]|\{\{[^}\n]{1,30}\}\}|\bXXX+\b|\bTODO\b|<nome>|\bfulano\b/gi);
const PASSIVE_AGGRESSIVE = [/conforme (?:j[aá] )?(?:informado|mencionado|dito|combinado) anteriormente/i, /como (?:eu )?j[aá] (?:disse|falei|informei|expliquei)/i, /mais uma vez/i, /pela (?:segunda|terceira|enésima) vez/i, /n[aã]o sei se (?:voc[eê] )?(?:viu|leu|recebeu)/i, /s[oó] (?:pra|para) (?:refor[cç]ar|lembrar)/i].map(W);
const HEDGES = W(/\b(?:desculpe (?:incomodar|o inc[oô]modo)|s[oó] uma d[uú]vida|s[oó] (?:pra|para) saber|se n[aã]o for incomodo|se poss[ií]vel|talvez|acho que|meio que)\b/gi);

export const LIMITS = { subject: 200, body: 20_000 };

function sentences(text) {
  const out = [];
  const re = /[^.!?\n]+(?:[.!?]+|\n|$)/g;
  for (const m of text.matchAll(re)) {
    const s = m[0].trim();
    if (s) out.push({ text: s, start: m.index + m[0].indexOf(s), end: m.index + m[0].indexOf(s) + s.length });
  }
  return out;
}
const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;

export function check({ subject = '', body = '' }) {
  const issues = [];
  const add = (id, severity, field, message, at = null) => issues.push({ id, severity, field, message, ...(at ?? {}) });
  const subj = String(subject).trim();
  const text = String(body);
  const nonEmpty = text.trim();

  // assunto
  if (!subj) add('assunto_vazio', 'alto', 'assunto', 'Sem assunto: e-mails sem assunto são ignorados ou caem no spam.');
  else {
    if (VAGUE_SUBJECTS.includes(plain(subj).replace(/[^a-z ]/g, '').replace(/^(re|fw|fwd)\s+/, '').trim())) add('assunto_vago', 'medio', 'assunto', `Assunto vago (“${subj}”): diga do que se trata, ex.: “Orçamento da reforma – resposta até sexta”.`);
    if (subj.length > 70) add('assunto_longo', 'dica', 'assunto', `Assunto com ${subj.length} caracteres: no celular aparecem uns 40–60.`);
    if (subj.length > 8 && subj === subj.toUpperCase() && /\p{L}/u.test(subj)) add('assunto_caps', 'medio', 'assunto', 'Assunto todo em maiúsculas parece grito e pode cair no spam.');
  }
  if (!nonEmpty) {
    add('corpo_vazio', 'alto', 'corpo', 'O e-mail está vazio.');
    return { stats: { words: 0, sentences: 0, paragraphs: 0, readingSeconds: 0 }, issues };
  }

  // estrutura
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!GREETINGS.test(lines[0] ?? '')) add('sem_saudacao', 'dica', 'corpo', 'Sem saudação no começo (ex.: “Olá, Marina,”).');
  const tail = lines.slice(-4).join(' ');
  if (!CLOSINGS.test(tail)) add('sem_despedida', 'dica', 'corpo', 'Sem despedida no fim (ex.: “Obrigado,” ou “Atenciosamente,”).');

  // pedido e prazo
  const sents = sentences(text);
  const asks = sents.filter((s) => REQUEST.test(s.text));
  if (asks.length && !DEADLINE.test(text)) add('pedido_sem_prazo', 'medio', 'corpo', 'Há um pedido, mas nenhum prazo: diga até quando precisa da resposta.', { start: asks[0].start, end: asks[0].end });
  if (!asks.length && words(text) > 40) add('sem_pedido', 'dica', 'corpo', 'Não ficou claro o que você espera de quem lê: termine com o pedido ou o próximo passo.');

  // anexo
  const att = ATTACH.exec(text);
  if (att) add('anexo', 'medio', 'corpo', 'O texto cita um anexo: confira se ele está anexado antes de enviar.', { start: att.index, end: att.index + att[0].length });

  // marcadores esquecidos
  for (const m of text.matchAll(PLACEHOLDER)) add('marcador', 'alto', 'corpo', `Marcador esquecido “${m[0]}”: troque pelo valor real.`, { start: m.index, end: m.index + m[0].length });

  // frases e parágrafos longos
  for (const s of sents) {
    const n = words(s.text);
    if (n > 35) add('frase_longa', 'dica', 'corpo', `Frase com ${n} palavras: divida em duas.`, { start: s.start, end: s.end });
  }
  let pos = 0;
  for (const para of text.split(/\n\s*\n/)) {
    const n = words(para);
    const start = text.indexOf(para, pos);
    pos = start + para.length;
    if (n > 90) add('paragrafo_longo', 'dica', 'corpo', `Parágrafo com ${n} palavras: quebre em blocos menores.`, { start, end: start + para.length });
  }

  // tom
  for (const re of PASSIVE_AGGRESSIVE) {
    const m = re.exec(text);
    if (m) add('tom_irritado', 'medio', 'corpo', `“${m[0]}” costuma soar irritado: prefira repetir a informação direto.`, { start: m.index, end: m.index + m[0].length });
  }
  const caps = [...text.matchAll(W(/\b[\p{Lu}]{4,}\b/g))].filter((m) => !/^(?:PDF|HTML|JSON|CNPJ|LTDA|ASAP|URGENTE|TODO|XXX+)$/.test(m[0]) || m[0] === 'URGENTE');
  if (caps.length >= 2) add('maiusculas', 'medio', 'corpo', `${caps.length} palavras em maiúsculas: parece grito.`, { start: caps[0].index, end: caps[0].index + caps[0][0].length });
  const bangs = text.match(/!{2,}/g);
  if (bangs) add('exclamacoes', 'dica', 'corpo', 'Exclamações repetidas (!!) deixam o tom ansioso.');
  const hedges = [...text.matchAll(HEDGES)];
  if (hedges.length >= 2) add('desculpas', 'dica', 'corpo', `${hedges.length} expressões que diminuem o pedido (“${hedges[0][0]}”…): seja direto, sem pedir desculpa por perguntar.`, { start: hedges[0].index, end: hedges[0].index + hedges[0][0].length });

  const w = words(text);
  if (w > 300) add('longo', 'dica', 'corpo', `${w} palavras: se for para decidir algo, resuma no começo e deixe os detalhes depois.`);
  const order = { alto: 0, medio: 1, dica: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return {
    stats: { words: w, sentences: sents.length, paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim()).length, readingSeconds: Math.max(5, Math.round((w / 200) * 60)) },
    issues,
  };
}

/** Rascunho por estrutura (sem IA): usa só o que a pessoa escreveu, na ordem de um bom e-mail. */
export function skeleton({ to = '', goal = '', points = [], ask = '', deadline = '', signature = '' }) {
  const name = String(to).trim();
  const out = [`Olá${name ? `, ${name}` : ''},`, ''];
  if (goal.trim()) out.push(goal.trim().replace(/([^.!?])$/, '$1.'), '');
  const list = points.map((p) => String(p).trim()).filter(Boolean);
  if (list.length) out.push(...list.map((p) => `- ${p}`), '');
  if (ask.trim()) out.push(`${ask.trim().replace(/([^.!?])$/, '$1')}${deadline.trim() ? ` até ${deadline.trim()}` : ''}${/[.!?]$/.test(ask.trim()) ? '' : '?'}`.replace(/\?\s*até (.+)\?$/, ' até $1?'), '');
  out.push('Obrigado,');
  if (signature.trim()) out.push(signature.trim());
  return out.join('\n');
}
