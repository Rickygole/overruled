import { verifyQuote } from './quotes.js';
import { normalizeText, sha256Hex } from './text.js';

// Crockford base32: no I, L, O or U.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const DEFAULT_REVIEW_MONTHS = 12;

export function decisionId(sourceType, sourceId, statementQuote) {
  const hex = sha256Hex(JSON.stringify([sourceType, String(sourceId), normalizeText(statementQuote)]));
  let n = parseInt(hex.slice(0, 8), 16);
  let id = '';
  for (let i = 0; i < 6; i += 1) {
    id += ALPHABET[n % 32];
    n = Math.floor(n / 32);
  }
  return `DEC-${id}`;
}

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Same day of the month `months` later, clamped to that month's last day. */
export function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export function evidence(sourceType, sourceId, url, quote) {
  return { sourceType, sourceId: String(sourceId), url, quote, quoteHash: sha256Hex(normalizeText(quote)) };
}

export function effectiveStatus(d, today) {
  if (d.status === 'superseded' || (d.status === 'active' && d.supersededBy)) return 'superseded';
  if (d.status === 'proposed' || d.status === 'rejected') return d.status;
  // Anything unrecognised can never raise a conflict.
  if (d.status !== 'active') return 'rejected';
  return isDate(d.reviewOn) && d.reviewOn >= String(today).slice(0, 10) ? 'active' : 'stale';
}

/** Activates a proposed decision. Returns only the records that changed. */
export function confirm(d, all, by, at) {
  if (d.status === 'active') return [];
  if (d.status !== 'proposed') throw new Error(`${d.id} is ${d.status} and cannot be confirmed`);
  const old = d.supersedes && d.supersedes !== d.id ? (all ?? []).find((x) => x.id === d.supersedes) : null;
  if (old?.supersededBy && old.supersededBy !== d.id) {
    throw new Error(`${old.id} was already replaced by ${old.supersededBy}`);
  }
  const changed = [{ ...d, status: 'active', confirmedBy: { accountId: by, at } }];
  if (old && old.status !== 'rejected') changed.push({ ...old, status: 'superseded', supersededBy: d.id });
  return changed;
}

export function reject(d, by, at) {
  if (d.status === 'rejected') return d;
  if (d.status !== 'proposed') throw new Error(`${d.id} is ${d.status} and cannot be rejected`);
  return { ...d, status: 'rejected', rejectedBy: { accountId: by, at } };
}

/** A person's intentional override: a proposed decision that replaces `old` once confirmed. */
export function proposeOverride({
  old, item, itemUrl, statement, why, itemQuote, by, at, reviewMonths = DEFAULT_REVIEW_MONTHS,
}) {
  const text = String(statement ?? '').trim();
  if (!text) throw new Error('An override needs a statement');
  const sourceId = item.key ?? 'draft';
  const records = [evidence('override', sourceId, itemUrl, text)];
  // The ticket quote is kept only if the ticket really says it.
  if ([item.summary, item.description].some((field) => verifyQuote(itemQuote, field).ok)) {
    records.push(evidence('jira-issue', sourceId, itemUrl, itemQuote));
  }
  const decidedOn = at.slice(0, 10);
  return {
    id: decisionId('override', `${sourceId}>${old.id}`, text),
    statement: text,
    rationale: String(why ?? '').trim(),
    approver: 'unknown',
    decidedOn,
    reviewOn: addMonths(decidedOn, reviewMonths),
    status: 'proposed',
    supersedes: old.id,
    supersededBy: null,
    entities: [...(old.entities ?? [])],
    scope: old.scope ?? '',
    evidence: records,
    extractedBy: { by: 'override' },
    confirmedBy: null,
    createdAt: at,
    proposedBy: { accountId: by, at },
  };
}
