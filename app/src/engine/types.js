// Shared data shapes. Types only: there is no runtime code here.

/**
 * @typedef {Object} Evidence
 * @property {'jira-issue'|'jira-comment'|'confluence-page'|'override'} sourceType
 * @property {string} sourceId
 * @property {string} url
 * @property {string} quote Verbatim text from the source.
 * @property {string} quoteHash
 */

/**
 * @typedef {Object} Decision Stored at kvs `dec:<id>`.
 * @property {string} id decisionId(sourceType, sourceId, statementQuote)
 * @property {string} statement
 * @property {string} rationale
 * @property {string} approver Verbatim, or 'unknown'.
 * @property {string} decidedOn YYYY-MM-DD
 * @property {string} reviewOn YYYY-MM-DD
 * @property {'proposed'|'active'|'superseded'|'rejected'} status 'stale' is derived, never stored.
 * @property {string|null} supersedes
 * @property {string|null} supersededBy
 * @property {string[]} entities Normalized tags.
 * @property {string} scope
 * @property {Evidence[]} evidence The first entry supports the statement.
 * @property {{by: 'llm'|'demo-bundle'|'override', model?: string, promptVersion?: string}} extractedBy
 * @property {{accountId: string, at: string}|null} confirmedBy
 * @property {{accountId: string, at: string}} [rejectedBy]
 * @property {{accountId: string, at: string}} [proposedBy] Set on overrides.
 * @property {string} createdAt
 */

/**
 * @typedef {Object} WorkItem The input to a check.
 * @property {string|null} key
 * @property {string} summary
 * @property {string} description Plain text.
 */

/**
 * @typedef {Object} Finding One candidate decision.
 * @property {string} decisionId
 * @property {'contradicts'|'consistent'|'unrelated'|'ambiguous'|null} label
 * @property {number|null} confidence
 * @property {string|null} itemQuote Only set when verified against the work item.
 * @property {string|null} decisionQuote Only set when taken from the decision's evidence.
 * @property {string} reasoning
 * @property {'conflict'|'related'|'none'} state
 * @property {{status: boolean, quotes: boolean, label: boolean, confidence: boolean,
 *             sharedTag: boolean, secondPass: 'pass'|'fail'|'skipped'}} gates
 * @property {null|'status'|'quotes'|'label'|'confidence'|'sharedTag'|'secondPass'} stoppedBy
 * @property {string} reason Plain language, shown in the panel.
 */

/**
 * @typedef {Object} CheckResult Stored at kvs `check:<issueKey>`.
 * @property {string|null} issueKey
 * @property {string} contentHash
 * @property {number} decisionsVersion
 * @property {'conflict'|'related'|'none'|'error'} state
 * @property {boolean} abstained
 * @property {string} reason
 * @property {Finding[]} findings
 * @property {string|null} model
 * @property {string} promptVersion
 * @property {number} llmCalls
 * @property {null|{kind: 'rate_limited'|'quota'|'bad_output'|'http'|'not_configured',
 *                  message: string, retryAfterSec?: number}} error
 * @property {string} checkedAt
 */

/**
 * @typedef {Object} Llm
 * @property {(req: {task: 'classify'|'second'|'extract', system: string, user: string, maxTokens: number}) =>
 *            Promise<{json: object, model: string, usage: {prompt_tokens: number, completion_tokens: number}}>} completeJson
 */

export {};
