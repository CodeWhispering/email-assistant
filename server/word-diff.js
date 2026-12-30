/**
 * Diferença palavra a palavra (espaços e quebras de linha preservados), para mostrar o que a
 * revisão mudou. Usa a maior subsequência comum, com corte para textos muito grandes.
 */
export const tokens = (s) => String(s).match(/\s+|[\p{L}\p{N}'’-]+|[^\s\p{L}\p{N}]/gu) ?? [];
const LIMIT = 6_000_000;

export function diffWords(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre += 1;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf += 1;
  const x = A.slice(pre, A.length - suf);
  const y = B.slice(pre, B.length - suf);
  const out = [];
  const push = (op, t) => {
    const last = out.at(-1);
    if (last && last.op === op) last.text += t;
    else out.push({ op, text: t });
  };
  A.slice(0, pre).forEach((t) => push('equal', t));
  if (x.length * y.length > LIMIT) {
    push('del', x.join(''));
    push('add', y.join(''));
  } else {
    const n = x.length;
    const m = y.length;
    const t = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (x[i] === y[j]) {
        push('equal', x[i]);
        i += 1;
        j += 1;
      } else if (t[i + 1][j] >= t[i][j + 1]) push('del', x[i++]);
      else push('add', y[j++]);
    }
    while (i < n) push('del', x[i++]);
    while (j < m) push('add', y[j++]);
  }
  A.slice(A.length - suf).forEach((t) => push('equal', t));
  // espaço sozinho entre duas mudanças vira parte delas (fica mais legível)
  return out.filter((p) => p.text);
}

/** Proporção do texto que mudou (0 a 1), contando palavras. */
export function changeRatio(parts) {
  const count = (s) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  const changed = parts.filter((p) => p.op !== 'equal').reduce((a, p) => a + count(p.text), 0);
  const total = parts.reduce((a, p) => a + count(p.text), 0);
  return total ? changed / total : 0;
}
