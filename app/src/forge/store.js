// Forge key-value storage. KVS keys may not contain "/", so composite keys use ":".
import { kvs, WhereConditions } from '@forge/kvs';
import { sha256Hex } from '../engine/text.js';
import { DEFAULT_SETTINGS, todayOf } from './pure.js';

const TRANSACTION_LIMIT = 25;
const DAY_TTL = { value: 2, unit: 'DAYS' };

async function queryPrefix(prefix) {
  const rows = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    rows.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor);
  return rows;
}

/** Writes the key only if it does not exist. Returns false if someone else got there first. */
export async function claim(key, value, ttl) {
  try {
    await kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS', ...(ttl && { ttl }) });
    return true;
  } catch (error) {
    if ((await kvs.get(key)) !== undefined) return false;
    throw error;
  }
}

export const release = (key) => kvs.delete(key);

// ---------- decisions ----------

export const getDecisions = async () => (await queryPrefix('dec:')).map((r) => r.value);

export const getDecision = (id) => kvs.get(`dec:${id}`);

export async function putDecisions(decisions) {
  if (decisions.length === 1) {
    await kvs.set(`dec:${decisions[0].id}`, decisions[0]);
    return;
  }
  for (let i = 0; i < decisions.length; i += TRANSACTION_LIMIT) {
    const tx = kvs.transact();
    for (const d of decisions.slice(i, i + TRANSACTION_LIMIT)) tx.set(`dec:${d.id}`, d);
    await tx.execute();
  }
}

/** Stores only decisions that do not exist yet, so a re-run never downgrades a reviewed one. */
export async function addDecisions(decisions) {
  const added = [];
  for (const d of decisions) {
    if (await claim(`dec:${d.id}`, d)) added.push(d.id);
  }
  return added;
}

export const deleteDecision = (id) => kvs.delete(`dec:${id}`);

export const getDecisionsVersion = async () => (await kvs.get('dver')) ?? 0;

export async function bumpDecisionsVersion() {
  // A timestamp is always a new value, so two concurrent bumps cannot cancel each other out.
  await kvs.set('dver', Date.now());
}

// ---------- checks, comments, labels ----------

export const getCheck = (issueKey) => kvs.get(`check:${issueKey}`);
export const putCheck = (issueKey, result) => kvs.set(`check:${issueKey}`, result);
export const listChecks = async () =>
  (await queryPrefix('check:')).map((r) => ({ issueKey: r.key.slice('check:'.length), result: r.value }));

export const getComment = (issueKey, decisionId) => kvs.get(`cmt:${issueKey}:${decisionId}`);
export const putComment = (issueKey, decisionId, record) => kvs.set(`cmt:${issueKey}:${decisionId}`, record);
export const listCommentRecords = async (issueKey) =>
  (await queryPrefix(`cmt:${issueKey}:`)).map((r) => ({
    decisionId: r.key.slice(`cmt:${issueKey}:`.length),
    ...r.value,
  }));

export const getLabelled = async (issueKey) => Boolean(await kvs.get(`lbl:${issueKey}`));
export const setLabelled = (issueKey, on) =>
  on ? kvs.set(`lbl:${issueKey}`, true) : kvs.delete(`lbl:${issueKey}`);

export const getReviewTask = (issueKey, decisionId) => kvs.get(`rt:${issueKey}:${decisionId}`);
export const putReviewTask = (issueKey, decisionId, key) => kvs.set(`rt:${issueKey}:${decisionId}`, { key });

// ---------- progress flags ----------

/** "A check is queued or running". Expires on its own if a consumer dies. */
export const setPending = (issueKey) =>
  kvs.set(`pending:${issueKey}`, Date.now(), { ttl: { value: 3, unit: 'MINUTES' } });
export const clearPending = (issueKey) => kvs.delete(`pending:${issueKey}`);
export async function isPending(issueKey) {
  const at = await kvs.get(`pending:${issueKey}`);
  return Boolean(at && Date.now() - at < 3 * 60_000);
}

/** Outcome of a queued capture or live sample, read by the UI while it polls. */
export const getJob = (name) => kvs.get(`job:${name}`);
export const putJob = (name, value) =>
  kvs.set(`job:${name}`, { ...value, at: new Date().toISOString() }, { ttl: { value: 7, unit: 'DAYS' } });

// ---------- settings, demo, feedback, budget ----------

export const getSettings = async () => ({ ...DEFAULT_SETTINGS, ...(await kvs.get('settings')) });
export const putSettings = (settings) => kvs.set('settings', settings);

export const getDemo = () => kvs.get('demo');
export const putDemo = (demo) => kvs.set('demo', demo);
export const deleteDemo = () => kvs.delete('demo');

export const addFeedback = (issueKey, decisionId, entry) =>
  kvs.set(`fb:${issueKey}:${decisionId}:${Date.now()}`, { ...entry, decisionId });
export const listFeedback = async (issueKey) => (await queryPrefix(`fb:${issueKey}:`)).map((r) => r.value);

const quotaKey = () => `quota:${todayOf()}`;

export async function getQuota() {
  const [calls = 0, { dailyCallBudget }] = await Promise.all([kvs.get(quotaKey()), getSettings()]);
  return { calls, remaining: dailyCallBudget - calls, budget: dailyCallBudget };
}

/** Requests one person may trigger by hand in a day, so nobody can use up the shared budget alone. */
const PERSONAL_LIMIT = 60;

/** Counts a hand-triggered request under a one-day hash, so the account ID itself is never stored. Returns false when this person has used up today's share. */
export async function takePersonalTurn(accountId) {
  const key = `uq:${sha256Hex(`${todayOf()}:${accountId || 'unknown'}`).slice(0, 32)}`;
  const used = (await kvs.get(key)) ?? 0;
  if (used >= PERSONAL_LIMIT) return false;
  await kvs.set(key, used + 1, { ttl: DAY_TTL });
  return true;
}

/**
 * Counts `n` model calls against today's budget. Returns a negative `remaining`, and counts
 * nothing, when they do not fit. KVS has no atomic increment, so simultaneous callers can
 * overshoot by a call or two; queued work is already serialized.
 */
export async function incrQuota(n) {
  const { calls, remaining, budget } = await getQuota();
  if (n > remaining) return { calls, remaining: remaining - n, budget };
  await kvs.set(quotaKey(), calls + n, { ttl: DAY_TTL });
  return { calls: calls + n, remaining: remaining - n, budget };
}
