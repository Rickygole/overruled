import { createHash } from 'node:crypto';

// Soft hyphen, zero-width characters, word joiner and byte order mark.
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
const SINGLE_QUOTES = /[\u2018\u2019\u201A\u201B\u2032]/g;
const DOUBLE_QUOTES = /[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g;
const DASHES = /[\u2010-\u2015\u2212]/g;

function fold(s) {
  return String(s ?? '')
    .replace(INVISIBLE, '')
    .normalize('NFKC')
    .replace(SINGLE_QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(DASHES, '-');
}

export function normalizeText(s) {
  return fold(s).replace(/\s+/g, ' ').trim();
}

/** Like normalizeText, but a whitespace run that holds a line break stays one '\n'. */
export function normalizeLines(s) {
  return fold(s).replace(/\s+/g, (run) => (/[\n\r\u2028\u2029]/.test(run) ? '\n' : ' ')).trim();
}

export function sha256Hex(s) {
  return createHash('sha256').update(String(s), 'utf8').digest('hex');
}

const INLINE = new Set([
  'text', 'hardBreak', 'mention', 'emoji', 'inlineCard', 'date', 'status', 'mediaInline',
  'inlineExtension', 'placeholder',
]);

function inlineText(node) {
  const attrs = node.attrs ?? {};
  switch (node.type) {
    case 'text':
      // Struck-through text has been retracted by its author, so it is never quoted or checked.
      return node.marks?.some((m) => m.type === 'strike') ? '' : (node.text ?? '');
    case 'hardBreak':
      return '\n';
    case 'mention':
    case 'status':
      return attrs.text ?? '';
    case 'emoji':
      return attrs.text ?? attrs.shortName ?? '';
    case 'inlineCard':
      return attrs.url ?? '';
    case 'date': {
      const ms = Number(attrs.timestamp);
      const date = new Date(ms);
      return attrs.timestamp && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
    }
    default:
      return '';
  }
}

function collectLines(node, lines) {
  const title = node.attrs?.title;
  if (typeof title === 'string') lines.push(title);
  if (!Array.isArray(node.content)) return;
  let run = '';
  const flush = () => {
    if (run.trim()) lines.push(run.trim());
    run = '';
  };
  for (const child of node.content) {
    if (!child || typeof child !== 'object') continue;
    if (INLINE.has(child.type)) {
      run += inlineText(child);
    } else {
      flush();
      collectLines(child, lines);
    }
  }
  flush();
}

/** Jira ADF to plain text, one line per block. */
export function adfToText(adf) {
  if (!adf || typeof adf !== 'object') return '';
  const lines = [];
  collectLines(adf, lines);
  return lines.join('\n');
}
