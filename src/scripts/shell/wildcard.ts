const LINE_BREAK = /[\n\r\p{Zl}\p{Zp}]/u;

const matchesAt = (segment: string, text: string, at: number) => {
  if (at < 0 || at + segment.length > text.length) return false;
  for (let i = 0; i < segment.length; i++)
    if (segment[i] !== '?' && segment[i] !== text[at + i]) return false;
  return true;
};

const find = (segment: string, text: string, from: number) => {
  if (!segment.includes('?')) return text.indexOf(segment, from);
  for (let at = from; at + segment.length <= text.length; at++)
    if (matchesAt(segment, text, at)) return at;
  return -1;
};

const matchGlob = (pattern: string, text: string) => {
  const [head = '', ...rest] = pattern.split('*');
  const tail = rest.pop();
  if (tail === undefined)
    return head.length === text.length && matchesAt(head, text, 0);
  const end = text.length - tail.length;
  if (head.length > end || !matchesAt(head, text, 0)) return false;
  if (!matchesAt(tail, text, end)) return false;
  let at = head.length;
  for (const part of rest) {
    const found = find(part, text, at);
    if (found < 0 || found + part.length > end) return false;
    at = found + part.length;
  }
  return true;
};

export const wildcardMatch = (term: string, text: string, whole = false) => {
  if (whole) return !LINE_BREAK.test(text) && matchGlob(term, text);
  const pattern = `*${term}*`;
  if (!matchGlob(pattern, text)) return false;
  return (
    !LINE_BREAK.test(text) ||
    text.split(LINE_BREAK).some((line) => matchGlob(pattern, line))
  );
};
