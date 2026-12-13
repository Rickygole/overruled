# Overruled

**Cite the decision, or stay quiet.**

Project page: https://overruled-henna.vercel.app

Overruled is a Forge app for Jira and Confluence. It records the decisions a team has made and reads
new Jira issues against them. When an issue goes against a decision that is still in force, it quotes
both word for word, names who approved the decision and links the source. When it can't prove a
conflict, it doesn't raise one, and it tells you which check stopped it.

## What it does

| Where | What you get |
|---|---|
| Every Jira issue | A status in the side bar: Conflict, Related but not proven, or Nothing found. Open it for both quotes and the reason. |
| A conflict | Open a linked review task, dismiss it, or propose a new decision that replaces the old one. |
| Confluence page, Jira comment | "Record decision" finds the decision, the reason and the approver. An admin confirms it before it is used. |
| Apps > Overruled | All decisions, proposals waiting for confirmation, the evaluation and settings. |
| Rovo chat | The Overruled agent answers "why did we decide this?" from recorded decisions only. |
| MCP | A coding agent can check a planned change before it opens a ticket or a pull request. |

## How a conflict is decided

The model gives an opinion and ordinary code decides. The whole check is one function,
`checkItem(item, decisions, llm, cfg)` in [`app/src/engine`](app/src/engine), and the evaluation runs that
same code. A conflict needs all six checks, in this order:

1. **Status.** The decision is in force. Proposed, rejected, replaced and overdue decisions don't count.
2. **Quotes.** Both quotes are in their sources word for word, and the text around them doesn't rule
   them out. A bullet under "Out of scope" is not a plan.
3. **Label.** The model says the issue goes against the decision.
4. **Confidence.** At or above the threshold.
5. **Same subject.** Both name the same system or topic, or check 6 answers with a clear no.
6. **Both true?** Asked separately whether both could be true at once, the model does not say yes.

If the model is unavailable or the daily allowance is used up, the app shows an error. There are no
prepared answers to fall back on.

## Evaluation

<!-- eval:start -->
On the 44 locked cases, run once on 13 December 2026 with `openai/gpt-oss-120b`:

| System | Conflicts caught (of 18) | False flags (of 26) |
|---|---|---|
| Matching names only, no model | 12 | 14 |
| The model with no checks | 18 | 0 |
| Overruled without the last check | 13 | 0 |
| **Overruled** | **18** | **0** |

The model with no checks did exactly as well, so this set doesn't show that the checks make the app more
accurate. The cases were too easy to tell the two apart. What the checks do give is a guarantee: nothing
is flagged unless both quotes are in their sources and the decision is still in force. With this few
cases, a true false flag rate of around 10% could still show up as zero.
<!-- eval:end -->

There are 32 development cases and 44 test cases, all synthetic, written and labelled by one person.
The test cases were locked by hash before any tuning ([`eval/LOCK.json`](eval/LOCK.json)), and tuning used
the development cases only. See [eval/README.md](eval/README.md) to run it.

## Try it

1. Install Overruled on your Jira site. Use the [install link](https://overruled-henna.vercel.app/install). You need to be an admin of a site that has both Jira and Confluence.
2. Open **Apps > Overruled**, choose a project and press **Load demo data**. This makes no model calls.
3. Create an issue in that project. Give it a few seconds and refresh: the side bar should say **Conflict**.
   - Summary: `Billing service reads directly from the Orders database`
   - Description: `For faster reporting, the Billing service will read directly from the Orders database.`
4. Create another. This one should say **Related, not proven**, with no comment on the issue.
   - Summary: `Add a read replica for the Orders database`
   - Description: `Add a read replica for the Orders database.`
5. In Rovo chat, pick the **Overruled** agent and ask `Can the Billing service read the Orders database?`
6. Write an issue of your own. The demo issues are not special-cased.

### MCP

Atlassian keeps outside access off by default. An admin turns it on in Atlassian Administration > Apps >
Sites > (site) > Connected apps. Then point a client at
`https://mcp.atlassian.com/forge/2a6764b1-b1e8-46df-92e0-d4f100f5700d`. The tools are `search-decisions`,
`explain-decision` and `check-conflict`. Guidance for agents is in [site/skill.md](site/skill.md).

## Privacy

Issue and decision text is sent to Groq, an outside company that runs the language model. Issues with a
security level, restricted comments and restricted pages are not sent. Decisions, results and settings
stay in Forge storage. People see a decision's content only if they can open its source.
Details: [privacy page](https://overruled-henna.vercel.app/privacy.html).

## Limits

- The evaluation is small and synthetic. It compares versions of the app; it doesn't predict accuracy on
  your issues.
- Overruled only knows decisions that someone recorded and confirmed.
- It finds candidates by shared names and words, so it can miss a decision phrased very differently. It
  reads at most five decisions and about 4,000 characters per issue, and says so when it stops short.
- The text rules for "not", "out of scope" and similar are written for English.
- Every install shares one free daily allowance of model calls.

## Repository

| Path | What it is |
|---|---|
| `app/` | The Forge app: manifest, engine, Forge layer, UI Kit screens, demo data |
| `eval/` | Labelled cases, lock file, harness and results |
| `site/` | Project page and `skill.md` |
| `docs/` | Architecture |

Run the tests with Node 22 or later, after `npm install` in `app/`:

```sh
node --test "app/src/**/*.test.js" "eval/**/*.test.mjs"
```

---

An independent hackathon entry, not affiliated with Atlassian. Jira and Confluence are trademarks of
Atlassian.
