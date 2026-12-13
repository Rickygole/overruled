# Overruled

**Project page:** https://overruled-henna.vercel.app

**Cite the decision, or stay quiet.**

A Forge app that checks new Jira work against recorded team decisions. When a ticket contradicts an
active decision, it quotes the decision and the ticket word for word, names the approver, and links
the source. When it cannot prove a conflict, it does not raise one, and it says why.

Status: in development for a hackathon. This README describes the design. Anything not yet built
is marked as planned. There is no install link and no evaluation result yet.

## How a Conflict is decided

The model proposes and fixed checks decide. The whole check is one pure function,
`checkItem(item, decisions, llm, cfg)`, in `app/src/engine/`. A Conflict needs all six checks to
pass, in order:

1. **Status**: the decision is active (not proposed, rejected, superseded or past review).
2. **Quotes**: both quotes are found word for word in their sources.
3. **Label**: the model labels the work as contradicting the decision.
4. **Confidence**: at or above the threshold.
5. **Shared tag**: the issue and the decision share a specific tag, such as a service or database.
6. **Second pass**: asked whether both could be true at once, the model does not say yes.

The first check that fails stops the finding, and the panel shows which one. "Nothing found" means no
proof either way. If the model is unavailable, the app shows an error; it never falls back to
prepared answers.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for data shapes, module contracts and the plan.

## Repository

| Path | What it is |
|---|---|
| `app/` | The Forge app: manifest, engine, Forge layer, UI Kit frontend, demo data |
| `eval/` | Labelled cases, the lock file and the eval harness (planned) |
| `site/` | The static project page and `skill.md` for agents |
| `docs/` | Architecture and copy |

## Project page

`site/` is plain HTML, CSS and a small script. There is no build step, no dependency, no analytics,
and nothing loads from another domain.

Run it locally:

```sh
python3 -m http.server 8000 --directory site
```

Deploy on Vercel Hobby: create a project from this repository, set **Root Directory** to `site`,
set **Framework Preset** to Other, and leave the build command empty. `site/vercel.json` sets the
security headers.

The evaluation section reads `site/data/eval-results.json`, which the eval script copies in after the
held-out run. Until that file exists, the section says "Not yet run". The page shows only numbers
from that file.

## Testing steps for judges

The install link is not published yet. Once it is:

1. Install Overruled on your Jira site.
2. Open **Overruled** from the Apps menu and go to **Settings**.
3. Pick a project where the app can create issues and click **Load demo data**. This makes no model
   calls. All demo names, services and decisions are synthetic.
4. Create an issue with summary `Billing service reads directly from the Orders database` and
   description `For faster reporting, the Billing service will read directly from the Orders database.`
   Expect **Conflict**.
5. Create an issue with summary `Add a read replica for the Orders database` and description
   `Add a read replica for the Orders database.` Expect **Related but not proven** and no comment.
6. In Rovo chat, ask the Overruled agent: `Why do services not share databases?`
7. On the Overruled page, open the **Eval** tab.
8. For MCP, see below.

## MCP

External MCP access is off by default. A site or org admin enables it in Atlassian Administration >
Apps > Sites > (site) > Connected apps for Overruled. Endpoint
`https://mcp.atlassian.com/forge/2a6764b1-b1e8-46df-92e0-d4f100f5700d`, OAuth consent in the client.

Planned tools: `search_decisions`, `explain_decision`, `check_conflict`. Agent guidance is in
[site/skill.md](site/skill.md). A `none` result with `abstained: true` means no proof either way, not
permission.

## Privacy

Issue text and decision text are sent to Groq, a third-party model provider, to extract decisions and
check new work. Text passed to `check_conflict` is handled the same way. Decisions, findings,
feedback and settings are stored in Forge storage. Do not install Overruled on a site whose content
you are not allowed to send to Groq.

## Limits

- Demo data and the eval set are small and synthetic. They do not show production accuracy.
- Overruled knows only decisions that were captured and confirmed.
- Retrieval uses tags and keyword overlap, so a decision phrased very differently can be missed.
- Decisions come from Jira only.
- All installs share one model quota.

---

Overruled is an independent hackathon entry, not affiliated with Atlassian. Jira and Confluence are
trademarks of Atlassian.
