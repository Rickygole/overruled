import { effectiveStatus } from './decisions.js';
import { applyGates, DEFAULT_THRESHOLD } from './gates.js';
import { LlmError } from './llm.js';
import { parseClassification, parseSecondPass } from './parse.js';
import { classifyPrompt, isClipped, PROMPT_VERSION, secondPassPrompt } from './prompts.js';
import { retrieveCandidates } from './retrieve.js';
import { normalizeText, sha256Hex } from './text.js';

const CLASSIFY_MAX_TOKENS = 2000;
const SECOND_MAX_TOKENS = 800;
const MAX_CANDIDATES = 5;
const ORDER = { conflict: 0, related: 1, none: 2 };

export function contentHash(item) {
  return sha256Hex(JSON.stringify([normalizeText(item.summary), normalizeText(item.description)]));
}

/** The "model alone" ablation: its label decides, and no gate can stop it. */
function ungated(finding) {
  if (finding.stoppedBy === 'status' || finding.label === null) return finding;
  if (finding.label === 'contradicts') {
    return { ...finding, state: 'conflict', stoppedBy: null, reason: `The model says this ticket goes against ${finding.decisionId}.` };
  }
  return finding;
}

function summarise(findings) {
  const conflicts = findings.filter((f) => f.state === 'conflict');
  if (conflicts.length) {
    return { state: 'conflict', reason: `Conflicts with ${conflicts.map((f) => f.decisionId).join(', ')}.` };
  }
  const related = findings.find((f) => f.state === 'related');
  if (related) return { state: 'related', reason: related.reason };
  return {
    state: 'none',
    reason: findings.length
      ? 'No conflict with a recorded decision could be shown.'
      : 'No recorded decision matched this ticket.',
  };
}

export async function checkItem(item, decisions, llm, cfg) {
  const { today, useGates = true, secondPass = true, decisionsVersion = 0 } = cfg;
  if (!today) throw new Error('checkItem needs cfg.today');
  const gateCfg = { today, threshold: cfg.threshold ?? DEFAULT_THRESHOLD };

  const byStatus = (...wanted) => decisions.filter((d) => wanted.includes(effectiveStatus(d, today)));
  const ranked = retrieveCandidates(item, byStatus('active'), { today, k: Infinity });
  const cands = ranked.slice(0, MAX_CANDIDATES);
  // What was not read is said out loud, so a partial check never looks like a full one.
  const unread = ranked.slice(MAX_CANDIDATES).filter((c) => c.sharedTags.length > 0).length;
  const limits = [
    isClipped(item) ? 'This ticket is long, so only its first part was checked.' : '',
    unread ? `${unread} more related decision${unread === 1 ? ' was' : 's were'} not checked.` : '',
  ].filter(Boolean);
  // Replaced and out of date decisions are reported, never sent to the model.
  const retired = retrieveCandidates(item, byStatus('stale', 'superseded'), { today })
    .filter((c) => c.sharedTags.length > 0);

  const meta = { model: null, llmCalls: 0 };
  const finish = (fields) => ({
    issueKey: item.key ?? null,
    contentHash: contentHash(item),
    decisionsVersion,
    state: fields.state,
    abstained: fields.state !== 'conflict',
    reason: [fields.reason, ...(fields.error ? [] : limits)].join(' '),
    partial: limits.length > 0,
    findings: fields.findings,
    model: meta.model,
    promptVersion: PROMPT_VERSION,
    llmCalls: meta.llmCalls,
    error: fields.error ?? null,
    checkedAt: new Date().toISOString(),
  });

  async function ask(task, prompt, maxTokens) {
    if (!llm) throw new LlmError('not_configured', 'No model is configured.');
    meta.llmCalls += 1;
    let res;
    try {
      res = await llm.completeJson({ task, ...prompt, maxTokens });
    } catch (error) {
      if (error instanceof LlmError || error?.name === 'LlmError') throw error;
      throw new LlmError('http', 'The model request failed.');
    }
    meta.model ??= res.model ?? null;
    return res.json;
  }

  try {
    const worthAsking = cands.length > 0;
    let verdicts = new Map();
    if (worthAsking) {
      const json = await ask('classify', classifyPrompt(item, cands.map((c) => c.decision)), CLASSIFY_MAX_TOKENS);
      verdicts = parseClassification(json, cands.map((c) => c.decision.id));
    }

    const findings = [];
    for (const cand of cands) {
      const cls = verdicts.get(cand.decision.id) ?? null;
      let finding = applyGates(item, cand, cls, null, gateCfg);
      if (!useGates) finding = ungated(finding);
      else if (secondPass && (finding.state === 'conflict' || finding.stoppedBy === 'sharedTag') && cls) {
        // Without a shared name, only an explicit "no" here can show both texts are about one thing.
        const json = await ask('second', secondPassPrompt(item, cand.decision, finding), SECOND_MAX_TOKENS);
        finding = applyGates(item, cand, cls, parseSecondPass(json), gateCfg);
      }
      findings.push(finding);
    }
    for (const cand of retired) findings.push(applyGates(item, cand, null, null, gateCfg));
    findings.sort((a, b) => ORDER[a.state] - ORDER[b.state]);

    return finish({ ...summarise(findings), findings });
  } catch (error) {
    if (!(error instanceof LlmError) && error?.name !== 'LlmError') throw error;
    const failure = { kind: error.kind, message: error.message };
    if (error.retryAfterSec !== undefined) failure.retryAfterSec = error.retryAfterSec;
    // No partial answer: an unfinished check reports nothing but the failure.
    return finish({ state: 'error', reason: error.message, findings: [], error: failure });
  }
}
