# Submission

Text for the Devpost form, then the video script. Deadline: Tuesday 22 December 2026, 3:00pm ET.

## Form fields

- **Name:** Overruled
- **Tagline:** Cite the decision, or stay quiet.
- **Category:** Apps for Software Teams
- **Bonus:** Best Agents (a `rovo:agent` and three reusable actions) and Atlassian MCP (a `rovo:mcp` module)
- **Website:** https://overruled-henna.vercel.app
- **Code:** https://github.com/Rickygole/overruled
- **App ID:** 2a6764b1-b1e8-46df-92e0-d4f100f5700d

## Write-up

### Why

Teams settle things in a comment or on a page, then forget. Months later someone opens a ticket that does
the opposite, and nobody notices until review, or until it breaks. Search doesn't help, because you'd have
to know there was something to look for.

### What it does

Overruled records the decisions a team has made and reads every new Jira issue against them. If an issue
goes against a decision that is still in force, its side bar says Conflict. Open it and you see the
decision and the issue quoted next to each other, who approved the decision, and a link to where it was made.

The harder half is staying quiet. "Billing reads directly from the Orders database" breaks a rule that
services keep to their own data. "Add a read replica for the Orders database" uses nearly the same words
and breaks nothing. Overruled shows the second one as related, says which check stopped it, and posts
nothing on the issue.

From a conflict you can open a linked review task, dismiss it, or propose a new decision that replaces the
old one. Decisions come from Jira comments and Confluence pages, and an admin confirms each one first.

### How it works

It is one Forge app: an issue context panel with a live status label, an issue panel, a global page, a
Confluence content action, a product trigger, an async queue and consumer, Forge storage, a Rovo agent,
three Rovo actions and a Rovo MCP module.

A language model on Groq reads the issue against up to five decisions and gives an opinion. That opinion
can't flag anything by itself. Ordinary code checks that the decision is in force, that both quotes are
word for word in their sources and not under something like "Out of scope", that the model is confident,
that both are about the same thing, and that a second question, "could both be true?", doesn't come back yes.
The panel names the check that stopped it.

People see a decision's content only if they can open its source. That holds in the panel, in Rovo and over MCP.

### For coding agents

The same three tools are served over Atlassian MCP. An agent can check a plan before it writes code. The
answer always carries `abstained` and `reason`, so it can't mistake silence for permission. `skill.md` tells
agents when to call it and how to read the reply.

### Does it work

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

### What went wrong on the way

An internal attempt to break the app found that a ticket listing something under "Out of scope" could be
flagged for planning it. Both quotes were real, which is why the check passed. The quote check now reads the
heading and the sentence around a quote. The same review found that long tickets were cut without saying so;
now the panel says it.

### Limits

The cases are synthetic and one person labelled them. It only knows decisions someone recorded. It finds
them by shared names and words, so it can miss one phrased very differently. Issue text goes to Groq. All
installs share one free daily allowance of model calls. I haven't measured whether it reduces rework.

## Video script (about 3:30)

Record the installed app, 1080p or higher, with notifications off. Use one browser window, plus a terminal
for the MCP part. No music needed. Reset the demo data first: Settings > Remove demo data, then Load demo data.

| Time | Show | Say |
|---|---|---|
| 0:00 | The decision issue, ADR-001, with the rule on screen | "In April this team decided that no service reads another service's database. That's written down. Nobody will look for it." |
| 0:12 | Create the Billing issue, live. Refresh. Side bar says Conflict | "It's December, and someone opens this. Billing reads straight from the Orders database. Jira doesn't mind. Overruled does." |
| 0:35 | Open the panel: both quotes, approver, source link | "It shows the rule and the ticket, both word for word, who approved the rule, and where. I can check it myself in five seconds." |
| 0:55 | Click Create review task, open the linked task | "I can send it for review, or if we've changed our minds, record a new decision that replaces the old one." |
| 1:15 | Create the read replica issue. Side bar says Related, not proven. Open it | "Now nearly the same words. A read replica for the Orders database. That breaks nothing, so it isn't flagged, and nothing is posted on the ticket." |
| 1:35 | Point at the list of six checks | "It tells me which check stopped it. The model only gives an opinion. These six checks decide, and they're ordinary code." |
| 1:55 | Confluence page, menu, Record decision. Then confirm it in Jira | "Decisions come from where you already write them. It finds the sentence, the reason and the approver. An admin confirms it before it counts." |
| 2:20 | Rovo chat, Overruled agent: "Can the Billing service read the Orders database?" | "In Rovo you can just ask. It answers from recorded decisions, and if there isn't one, it says so." |
| 2:40 | MCP client in a terminal calling check-conflict | "Coding agents can ask too, before they write the code. No proof comes back as 'abstained', so they can't take silence for a yes." |
| 3:00 | Eval tab with the results table | Read the numbers from the Evaluation section above, including the misses. "Small set, made up by me, locked before I tuned anything." |
| 3:20 | The Conflict panel again, then the project page | "Overruled. Cite the decision, or stay quiet." |

Cut any row that doesn't work on the day. The MCP row needs outside access turned on by an admin first.

## Last checks

- [ ] Install link opens and installs on a site that has never had the app
- [ ] The two demo issues give the same answers three times in a row
- [ ] Video is public and plays in a private window
- [ ] Results on the site, in the app and here match
- [ ] Category, the agent bonus and the MCP bonus are all selected
- [ ] Submitted by Monday 21 December, a day early
