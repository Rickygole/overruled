# Overruled architecture

Overruled checks new Jira work against recorded team decisions. It flags a conflict only when it can
prove one, and it shows why when it cannot. Deadline: Dec 22 2026, 3pm ET. Budget: $0.

## 1. Principles the design rests on

**The key decision: the model proposes, deterministic gates decide.** The whole check is one pure
function, `checkItem(item, decisions, llm, cfg)`. It lives in `app/src/engine/` with no Forge imports,
and the LLM is an injected port. Three consequences follow:
- The eval script runs the exact production code in Node against Groq, so the numbers describe the
  shipped behavior and not a copy of it.
- Ablations are config flags (`useGates`, `secondPass`), so they cost no extra code.
- Refusal is data. Every finding records which gate stopped it, and the panel shows that reason.

Other rules:
1. **Cite or stay quiet.** Every quote shown must be a verbatim substring of its source after
   normalization. If a quote fails that check, its finding cannot be a Conflict.
2. **Jira-only core.** Decision sources are Jira issues and Jira comments. Confluence capture is
   stretch S2, because an install that spans products is a risk on judge sites.
3. **No silent fallbacks.** If the model is rate-limited, out of quota or returns bad JSON, the state is
   `error` and the panel says so. There are no canned answers and no hidden switch to another model.
4. **Staleness is computed at read time** (`reviewOn < today`). There is no scheduled sweep.
5. **Budget-aware.** A check makes one classify call over at most 5 candidates. A second call runs only
   when a candidate is labelled `contradicts`. Results are cached by content hash plus decisions version.
6. **No leaks.** Capture skips issues that have a security level, comments with restricted
   `visibility`, and projects that are not watched. The panel hides quotes from sources the viewer
   cannot read.

## 2. Directory layout and ownership

| Path | Owner | Notes |
|---|---|---|
| `app/manifest.yml`, `app/package.json` | WS2 | Scopes are final from the first real deploy (section 5) |
| `app/src/engine/**` (incl. `package.json` `{"type":"module"}`, `test/`) | WS1 | Pure ESM. Imports use explicit `.js` extensions. Only `node:crypto` is allowed |
| `app/src/forge/**` | WS2 | Triggers, consumer, resolvers, Rovo/MCP actions, storage, Jira client |
| `app/src/index.js` | WS2 | Re-exports every handler named in the manifest |
| `app/src/frontend/**` | WS3 | `issue-panel.jsx`, `global-page.jsx`, `components/*.jsx` |
| `app/src/demo-data/**` | WS4 | `corpus.json`, `scenarios.json`, `eval-results.json` (copied by the eval script) |
| `eval/**` | WS4 | `cases.dev.json`, `cases.test.json`, `decisions.json`, `LOCK.json`, `run.mjs`, `metrics.mjs`, `results/` |
| `site/**`, `README.md` | WS5 | Static page, `site/skill.md`, `site/data/eval-results.json` (copied by WS4 script) |
| `docs/ARCHITECTURE.md` | lead | Contract changes go here first |

WS2 deletes `src/smoke/`, `src/smoke-entry.js`, `src/jira-*.js` and `src/resolvers/`. WS3 deletes
`src/frontend/main-ui-kit/`. Add `eval/cache/` to `.gitignore`.

## 3. Data shapes (JSDoc typedefs in `app/src/engine/types.js`, frozen after day 1)

```js
/** Decision. Stored at kvs `dec:<id>`. */
{ id: 'DEC-7K2QF9',            // decisionId(sourceType, sourceId, statementQuote), deterministic
  statement: string, rationale: string, approver: string /* verbatim or 'unknown' */,
  decidedOn: 'YYYY-MM-DD', reviewOn: 'YYYY-MM-DD',   // default decidedOn + settings.reviewMonths
  status: 'proposed'|'active'|'superseded'|'rejected', // 'stale' is derived, never stored
  supersedes: string|null, supersededBy: string|null,
  entities: string[] /* normalized tags */, scope: string,
  evidence: [{ sourceType: 'jira-issue'|'jira-comment'|'override', sourceId: string,
               url: string, quote: string, quoteHash: string }],
  extractedBy: { by: 'llm'|'demo-bundle'|'override', model?: string, promptVersion?: string },
  confirmedBy: { accountId: string, at: string } | null, createdAt: string }

/** WorkItem: the input to a check. */
{ key: string|null, summary: string, description: string /* plain text */ }

/** Finding: one candidate decision. */
{ decisionId: string, label: 'contradicts'|'consistent'|'unrelated'|'ambiguous'|null,
  confidence: number|null, itemQuote: string|null, decisionQuote: string|null, reasoning: string,
  state: 'conflict'|'related'|'none',
  gates: { status: boolean, quotes: boolean, label: boolean, confidence: boolean,
           sharedTag: boolean, secondPass: 'pass'|'fail'|'skipped' },
  stoppedBy: null|'status'|'quotes'|'label'|'confidence'|'sharedTag'|'secondPass',
  reason: string /* plain-language, shown in panel */ }

/** CheckResult. Stored at kvs `check:<issueKey>`; returned by check_conflict. */
{ issueKey: string|null, contentHash: string, decisionsVersion: number,
  state: 'conflict'|'related'|'none'|'error', abstained: boolean, reason: string,
  findings: Finding[], model: string|null, promptVersion: string, llmCalls: number,
  error: null|{ kind: 'rate_limited'|'quota'|'bad_output'|'http'|'not_configured', message: string },
  checkedAt: string }
```
State aggregation: `conflict` if any finding is a conflict. Otherwise `related` if any finding is
related. Otherwise `none`. `abstained = state !== 'conflict'`. A candidate is `related` when it shares a
strong tag with the item and either its label is not `unrelated` or it was stopped by `status`
(superseded or stale, with the reason naming the decision that replaced it or the review date).
Superseded and stale candidates are never sent to the model.

Settings (`settings`): `{ watchedProjects: string[], threshold: 0.75, reviewMonths: 12,
commentOnConflict: true, dailyCallBudget: 300 }`.
Feedback (`fb:<issueKey>:<decisionId>:<epochMs>`): `{ action: 'dismissed'|'override', by, at, note }`.

## 4. Module contracts

### WS1 engine (`app/src/engine/`, each file has a matching `test/*.test.js`)
```js
// text.js
normalizeText(s: string): string            // NFKC, smart quotes/dashes to ASCII, collapse whitespace, trim
sha256Hex(s: string): string
adfToText(adf: object|null): string          // Jira ADF to plain text, paragraphs joined by '\n'
// quotes.js
verifyQuote(quote: string, source: string): { ok: boolean, reason?: 'empty'|'too_short'|'not_found' }
  // case-sensitive substring on normalizeText of both sides; requires >= 4 words
// tags.js
normalizeTag(raw: string): string            // 'Orders DB' and 'orders database' both become 'orders-db' (ALIASES table)
buildVocabulary(decisions: Decision[]): Map<string, string>   // alias -> tag
extractTags(text: string, vocab: Map<string,string>): string[]
isStrongTag(tag: string): boolean            // false for GENERIC set: database, service, api, team...
// prefilter.js
hasDecisionLanguage(text: string): boolean   // we will / will not / agreed / decided / rejected / going with / ADR
// decisions.js
decisionId(sourceType: string, sourceId: string, statementQuote: string): string
effectiveStatus(d: Decision, today: string): 'proposed'|'active'|'stale'|'superseded'|'rejected'
confirm(d: Decision, all: Decision[], by: string, at: string): Decision[]  // returns changed records; sets supersededBy on d.supersedes
reject(d: Decision, by: string, at: string): Decision
proposeOverride({ old: Decision, item: WorkItem, itemUrl: string, statement: string, why: string,
                  itemQuote: string, by: string, at: string }): Decision  // status 'proposed', supersedes old.id
// retrieve.js
retrieveCandidates(item: WorkItem, decisions: Decision[], { k = 5, today }):
  { decision: Decision, sharedTags: string[], tokenScore: number }[]
  // excludes proposed/rejected; ranks by strong-tag overlap, then token Jaccard, then decidedOn desc
// prompts.js
PROMPT_VERSION: string
classifyPrompt(item: WorkItem, cands: Decision[]): { system: string, user: string }   // one call, all candidates
secondPassPrompt(item: WorkItem, d: Decision, f: Finding): { system: string, user: string }
extractPrompt(sourceText: string): { system: string, user: string }
// parse.js
parseClassification(json: unknown, candidateIds: string[]): Map<string, {label, confidence, itemQuote, decisionQuote, reasoning}>
parseSecondPass(json: unknown): { bothCanBeTrue: 'yes'|'no'|'unsure', reason: string }
parseExtraction(json: unknown): Array<Partial<Decision> & { quotes: Record<string,string> }>
  // all three throw LlmError('bad_output') on schema mismatch
// gates.js
applyGates(item: WorkItem, cand, cls, second|null, cfg: { threshold, today }): Finding
// check.js
checkItem(item: WorkItem, decisions: Decision[], llm: Llm,
          cfg: { threshold, today, useGates = true, secondPass = true, decisionsVersion }): Promise<CheckResult>
// extract.js
extractDecisions(source: { sourceType, sourceId, url, text, author }, llm: Llm, cfg: { today, reviewMonths }):
  Promise<{ accepted: Decision[], rejected: { reason: string }[] }>   // every quote verified; status 'proposed'
// llm.js
createGroqClient({ apiKey, fetchImpl, models = { classify: 'openai/gpt-oss-120b', extract: 'openai/gpt-oss-20b' },
                   maxRetries = 1, sleep, onUsage }): Llm
// Llm.completeJson({ task: 'classify'|'second'|'extract', system, user, maxTokens }) ->
//   Promise<{ json: object, model: string, usage: { prompt_tokens, completion_tokens } }>
// temperature 0, response_format json_object, reasoning_effort 'low'. Retries once on 429 only if
// retry-after <= 10 s. Otherwise throws LlmError{ kind, retryAfterSec }.
// comment.js
buildCommentAdf(result: CheckResult, d: Decision, panelHint: string): object  // carries marker text 'Overruled:<decisionId>'
```
Gate order (each one can stop the finding): `status` (only `active` passes; stale and superseded stop
here), `quotes` (both quotes verified), `label` (`contradicts`), `confidence` (>= threshold),
`sharedTag` (a strong shared tag, or an explicit `no` from the second pass when none is shared), `secondPass` (passes unless the answer is `yes`;
tunable on dev only). Keep issue text to at most 4,000 chars and each classify call to about 2,500
tokens (8k TPM limit).

### WS2 Forge layer (`app/src/forge/`)
- `store.js`: `getDecisions(): Decision[]` (paginates `kvs.query().where('key', beginsWith('dec:'))`), `putDecisions(ds)` (uses `kvs.transact()` when there are 2 or more), `bumpDecisionsVersion()`, `getCheck/putCheck(issueKey)`, `getSettings/putSettings`, `getDemo/putDemo`, `addFeedback`, `incrQuota(n): {calls, remaining}`.
- `jira.js`: `readItem(issueKey, as: 'app'|'user'): { item, url, securityLevel, projectKey }` (v3 with ADF converted by `adfToText`), `upsertComment(issueKey, decisionId, adf)` (stores `cmt:<issueKey>:<decisionId>`; edits rather than re-posting), `setConflictLabel(issueKey, on)`, `createIssue(projectKey, fields)`, `createReviewTask(issueKey, decisionId): key` (links with `Relates`), `listComments(issueKey)`.
- `llm-port.js`: `getLlm()` wraps `createGroqClient` with `@forge/api` `fetch`, `process.env.GROQ_API_KEY` (a Forge encrypted variable) and the `incrQuota` budget. A missing key gives `not_configured`.
- `triggers.js` `onIssueEvent(event)`: drops events where `selfGenerated` is true or the project is unwatched, then pushes `{type:'check', issueKey}` with `concurrency:{key:'groq', limit:1}`. Nothing else, because triggers must stay fast.
- `consumer.js` `consume(event)`: handles `check` (hash `summary+description`, skip if `check:` already has the same `contentHash` and `decisionsVersion`, `checkItem`, `putCheck`, comment and label only on `conflict`, comment updated or label removed when a prior conflict clears), `extractComment` (`{issueKey, commentId}` to `extractDecisions` to proposed decisions), and `liveEval` (3 bundled test cases). On `rate_limited` it returns `new InvocationError({ retryAfter, retryReason: FUNCTION_UPSTREAM_RATE_LIMITED })` once, then stores the `error` state.
- `resolvers.js` (one `Resolver`, shared by both UI modules; issueKey always comes from `req.context.extension.issue.key`, never from the payload):
  `getPanel() -> { setup: 'no-decisions'|'ready', checking: boolean, result: CheckResult|null, decisions: Record<id, DecisionView>, quotaExhausted: boolean }`,
  `recheck() -> {queued}`, `createReviewTask({decisionId}) -> {key}`,
  `recordOverride({decisionId, statement, why}) -> {decisionId}`, `dismiss({decisionId, note}) -> {ok}`,
  `listDecisionComments() -> {comments:[{id, excerpt, author, created}]}`, `recordFromComment({commentId}) -> {queued}`,
  `getDecisions() -> {rows: DecisionView[], counts:{active, proposed, stale, superseded, openConflicts}}`,
  `setStatus({id, action:'confirm'|'reject'}) -> {changed: string[]}`, `getSettings/saveSettings`, `listProjects()`,
  `loadDemo({projectKey}) -> DemoStatus`, `removeDemo() -> DemoStatus`, `getDemoStatus()`,
  `getEval() -> bundled eval-results.json`, `runLiveSample() -> {queued}`, `getLiveSample()`.
  `DecisionView` is a Decision plus `effectiveStatus` plus `visible`. Quotes whose source issue the
  viewer cannot read (an `asUser` GET returns 403/404) are replaced by `visible:false`.
- `actions.js` (Rovo agent and MCP): `searchDecisions({query, status?})`, `explainDecision({decisionId})`,
  `checkConflict({text, issueKey?})` returns `{summary, state, abstained, reason, findings:[{decisionId, approver,
  decisionQuote, itemQuote, url, stoppedBy}]}`. With `issueKey`, it reads the issue as the user and returns the cached check if the hash matches.
- `demo.js`: `loadDemo(projectKey)` is idempotent and **makes no LLM calls**. For each ADR in `demo-data/corpus.json` it searches JQL `labels = overruled-demo` before creating anything. It creates the ADR issues and background issues (labelled `overruled-demo`, using the first non-subtask issue type), reads each ADR back, and runs `verifyQuote` on every bundled quote (a failure aborts and is reported). It then stores the decisions (most `active` with `confirmedBy: demo-loader`, one `proposed`, and one superseded pair) and adds the project to `watchedProjects`. Without create permission it returns `{ok:false, needs:'pick a project where the app can create issues'}`. `removeDemo` deletes demo decisions. It deletes issues only if allowed; otherwise it returns a JQL link.

### WS3 UI Kit (`app/src/frontend/`, only `@forge/react` components, `DynamicTable` and not `Table`)
- **Issue panel**: the quote always comes first and the score second. The states are:
  - **Conflict**: decision quote next to issue quote, approver, link. Primary action: Create review task. Secondary: Record intentional override (a modal with statement and why, which creates a *proposed* decision, so say "awaits confirmation") and Dismiss.
  - **Related, not proven** (the hero state): the decision, plus `reason` from the stopping gate in plain words.
  - **Nothing found**, **Checking** (polls `getPanel` every 3 s for up to 60 s), and **Error** (exact `error.message`, "no result was guessed"; Check again).
  - **Empty site**: Load demo data. Also a collapsible "Record decision from a comment" that lists comments with decision language.
- **Global page**, with three tabs. **Decisions**: a counts row and one `DynamicTable` (status lozenge, statement, approver, review date, source link), where proposed rows get Confirm and Reject. **Eval**: the committed results table with raw counts, split, model, git sha, and a "Run 3-case live sample" button labelled as live. **Settings**: project picker, watched projects, threshold, Load/Remove demo, and the Groq status.

### WS4 corpus, eval set and harness
- `app/src/demo-data/corpus.json`: `{ adrs: [{ slug, summary, description, decisions: [{ statement, rationale, approver, decidedOn, entities, scope, status, supersedes?, quotes: { statement, rationale, approver } }] }], background: [{summary, description}] }`. About 6 ADRs, including services owning their data stores and one superseded pair. All synthetic.
- `scenarios.json`: paste-ready Catch, Refuse (read replica) and Superseded ticket text, used by the site and the panel's empty state.
- `eval/decisions.json` holds a pool of decisions tagged by split. Each line of `cases.{dev,test}.json` is `{ id, group: 'contradicts'|'consistent'|'unrelated'|'adversarial', item: WorkItem, gold: { state: 'conflict'|'no_conflict', decisionId|null }, note }`. Dev has at least 30 cases. Test has **at least 36** (12 contradicts, 9 consistent, 9 unrelated, 6 adversarial covering negation, scope, supersession, staleness, quantity and synonyms).
- **Lock**: write `cases.test.json` and `LOCK.json` (`{sha256, lockedAt, commit}`) and commit them **before** any prompt tuning. `run.mjs --split test --final` refuses on a sha mismatch and runs the test split once per prompt version.
- `run.mjs` imports `../app/src/engine/index.js` and runs under `node --env-file=.env` (it never logs the key). It uses a token bucket (8k TPM) and `--max-calls`, prints its call plan first, and caches raw responses in `eval/cache/` (gitignored). The ablations **keyword-only / LLM alone / no second pass / full** are computed from one set of cached responses.
- `metrics.mjs`: `score(results, cases) -> { tp, fp, fn, tn, errors, abstained, precision, recall, falseFlagRate, evidenceValidity }`. Errors are counted, never dropped. The output goes to `eval/results/<split>-<date>.json` with raw per-case outputs, then is copied to `app/src/demo-data/eval-results.json` and `site/data/eval-results.json`. The write-up states that one person made all the labels.

### WS5 static site (`site/`, Vercel Hobby, no build step)
`index.html` + `styles.css`: what it does, the three scenarios, judge testing steps with paste text taken from `scenarios.json` (copy it in), and the eval table read from `data/eval-results.json` with raw counts and the split stated. The MCP section must say: **"External MCP access is off by default. A site or org admin enables it in Atlassian Administration > Apps > Sites > (site) > Connected apps for Overruled. Endpoint `https://mcp.atlassian.com/forge/2a6764b1-b1e8-46df-92e0-d4f100f5700d`, OAuth consent in the client."** `skill.md` says when to call each tool, and that `none` with `abstained:true` means no proof either way, not permission. The site also names its limits (synthetic data, small set). It must not use third-party logos.

## 5. Manifest (WS2, `app/manifest.yml`)
```yaml
app:
  rovo: { tag: overrule, description: "Checks Jira work against recorded team decisions; cites or abstains.",
          keywords: [decisions, adr, conflict-check] }   # tag <=8, desc <=100, keywords <=50 chars total; required for rovo:mcp from Jan 5 2027
modules:
  jira:issuePanel: [{ key: overruled-panel, resource: ui, render: native, resolver: {function: resolver}, title: Overruled }]
  jira:globalPage: [{ key: overruled-home, resource: ui-home, render: native, resolver: {function: resolver}, title: Overruled }]
  trigger: [{ key: issue-events, function: on-issue-event, events: [avi:jira:created:issue, avi:jira:updated:issue], filter: {ignoreSelf: true} }]
  consumer: [{ key: work-consumer, queue: overruled-work, function: consume }]
  action: search-decisions (GET), explain-decision (GET), check-conflict (GET), each with string inputs
  rovo:agent: [{ key: overruled-agent, name: Overruled, actions: [the 3 above], prompt: cite every decision; never answer
                 why-questions from general knowledge; say "I have no recorded decision on that"; always relay abstained+reason }]
  rovo:mcp: [{ key: overruled-mcp, name: Overruled, tools: [search-decisions, explain-decision, check-conflict] }]
  function: resolver, on-issue-event, consume (timeoutSeconds: 300), and 3 action handlers, all in index.<name>
permissions:
  scopes: [read:jira-work, write:jira-work, storage:app]   # resources: ui -> frontend/issue-panel.jsx, ui-home -> frontend/global-page.jsx
  external: { fetch: { backend: [{ address: api.groq.com }] } }
```
Deploy this scope set on day 1 and never change it. A scope change forces every judge install to
upgrade. Run `forge lint` after every manifest edit. **Stretch S2 (Confluence)** adds
`read:confluence-content.all` and the `avi:confluence:created:page` / `updated:page` triggers. Adding
it later costs a reinstall, so decide by Dec 15 or drop it.

## 6. Plan (ordered; WS1 and WS4-corpus start in parallel on day 1)
1. **Dec 13, lead/WS2**: final manifest and scopes, `app/src/engine/package.json` type module, a stub `engine/index.js`, one deploy to confirm that Forge bundles ESM `.js` imports. Set the Groq key with `forge variables set --encrypt` for development and production. Do a share-link install on a second site.
2. **Dec 13–14, WS1**: `text`, `quotes`, `tags`, `decisions`, `retrieve` with tests, then `llm`, `prompts`, `parse`, `gates`, `check` and `extract`, tested with a fake `Llm`.
3. **Dec 13–14, WS4**: corpus and scenarios, then cases plus **LOCK commit before tuning**.
4. **Dec 15–16, WS2**: store, jira, llm-port, trigger, consumer, resolvers, demo loader.
5. **Dec 15–17, WS3**: panel states against a mocked `invoke`, then the global page.
6. **Dec 16–17, WS4**: dev tuning (threshold, prompt), then the final test run, then commit the results and copy them to the app and site.
7. **Dec 17–18, WS2**: actions, agent, MCP, tested from a real MCP client against the deployed app.
8. **Dec 17–19, WS5**: site plus `skill.md`, deployed on Vercel. **Dec 20**: feature freeze; full walkthrough on a clean site; record the video.

## 7. Risks
- **Shared Groq quota.** Every judge install uses the one key in production variables (1,000/day, or possibly 100/day). Mitigations: hash cache, demo loads with no LLM calls, a per-install `dailyCallBudget`, and a live eval capped at 3 cases. If the limit drops, tell judges up front how many checks they can expect.
- **8k TPM.** One concurrency key `groq` with limit 1 serializes all calls. A burst of edits queues instead of failing.
- **Non-determinism.** gpt-oss at temperature 0 can still vary. Run the demo scenarios 10 times before recording, and report the eval from a single run.
- **ESM bundling** in Forge with a nested `type: module`. This is checked in step 1. Fallback: convert the engine to `.mjs`.
- **Confirming an override** marks the old decision superseded. Until a human confirms, the conflict stays shown (on purpose).
- **Visibility.** Rovo actions and MCP check permissions with `asUser`. If `asUser` is unavailable there, restrict MCP results to decisions from watched projects that the caller can browse (`mypermissions`).
- **Deliberately not built:** Confluence capture (S2), a separate Inbox, the stale sweep, a create-review-task action, project or space creation, and vector search.
