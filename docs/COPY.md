# Overruled: copy deck

Status: the app is in development. This copy describes the intended product. Before publishing any section, run through [Check before publishing](#check-before-publishing) and cut whatever has not shipped.

## Tagline

**Cite the decision, or stay quiet.**

Alternates:

- Know before you reopen it.
- Check new work against what was already decided.

Video line: "Search tells you what your team wrote. Overruled tells you when you are about to do the opposite."

## One-paragraph pitch

Overruled is a Forge app that records the decisions your team makes in Jira and Confluence, then checks new work against them. When a ticket contradicts an active decision, Overruled quotes the decision and the ticket word for word, links the source, and names the approver. When it cannot prove a conflict, it does not raise one. The same decisions can be queried from Rovo chat and, over MCP, by coding agents before they open a ticket or a pull request.

## Website copy

### Hero

# Your team already decided this.

Overruled tells you when new work goes against a recorded decision, and shows you the exact words. If it cannot prove the conflict, it stays quiet.

Primary button: **Install on your site**
Secondary button: **Watch the demo**

### The problem

**The reason is in a comment nobody will search for.**

Teams reopen rejected options, repeat failed experiments, and ship against old agreements. The reason behind the decision sits in one comment or one page. Search finds documents. It does not check new work against what was already decided.

Overruled is built for engineering managers and tech leads first, then product managers and anyone who joined after the decision was made.

### How it works

**1. Capture.** Publish a Confluence page or leave a Jira comment with decision language. Overruled proposes a decision with its statement, rationale, approver and quoted source. A person confirms or rejects it in the Decision Inbox.

**2. Check.** Create an issue, or edit its summary or description. The panel on the issue shows one of three results: **Conflict**, **Related but not proven**, or **Nothing found**. A conflict also adds a comment and a label.

**3. Explain.** Ask the Overruled agent in Rovo why something was decided. You get the decision, the rationale, the approver, the date and links. If nothing is recorded, it says so.

**4. Act.** From the panel, create a review task, record an intentional override, or dismiss the flag. An override creates a new decision that supersedes the old one.

**5. Review.** The decision health page shows active, proposed, stale and superseded decisions, and open conflicts.

Three rules:

- **Cite or stay quiet.** A quote that cannot be found word for word in its source is thrown away.
- **Measured, not claimed.** The app ships with a labelled test set you can run yourself.
- **Decisions expire.** Each one has a status and a review date. Stale and superseded decisions never raise a Conflict.

### When Overruled says nothing

**A tool that always flags is noise.**

Say your team decided that no service reads another service's database.

| New ticket | Result |
| --- | --- |
| Billing reads directly from the Orders database for faster reporting | **Conflict.** The decision is quoted and the approver named. |
| Add a read replica for the Orders database | **Related but not proven.** Same system, decision not broken. No comment is posted. |

A Conflict needs all of the following:

1. The decision is active and has not been superseded.
2. Both quotes appear word for word in their sources.
3. The model labels the work as contradicting the decision, with confidence at or above the threshold.
4. The issue and the decision share at least one strong tag, such as the same service or database.
5. A second pass does not conclude that both statements could be true at once.

If any one fails, there is no Conflict. When the result is Related, the panel tells you why it stopped. A decision past its review date can show as Related with a note to review it. A superseded decision is not flagged, and the panel says it has been superseded.

**Silence is not approval.** "Nothing found" means no proof either way.

### Evaluation

**Run the test yourself.**

The app ships with 60 labelled cases: 20 that contradict a decision, 15 that are consistent with one, 15 unrelated, and 10 adversarial (superseded and stale decisions, scope differences, near synonyms). Prompts and the confidence threshold are tuned on 30 development cases. Results are reported only on the other 30.

| System | Precision | Recall | False flag rate |
| --- | --- | --- | --- |
| Keyword overlap only | TBD | TBD | TBD |
| Model only, no verification | TBD | TBD | TBD |
| Overruled without the second pass | TBD | TBD | TBD |
| Overruled, full | TBD | TBD | TBD |

| Measure | Result |
| --- | --- |
| Abstention rate (cases ending as Related or Nothing found) | TBD |
| Evidence validity (shown quotes found word for word in their source) | TBD |
| Second labeller agreement on 20 cases | TBD, or state that one person made all labels |

These are results on a small synthetic set, not a measure of accuracy in production.

### Testing steps for judges

All names, services and decisions in the demo data are synthetic.

1. Open the install link (TBD) and install on your site.
2. Open **Overruled** in the global menu and go to **Settings**.
3. Click **Load demo data** and wait for it to finish.
4. Open the **Decision Inbox** and confirm the proposed decisions.
5. Create a Jira issue with the catch text below, then open the Overruled panel. Expect **Conflict**.

   Summary:
   ```
   Billing service reads directly from the Orders database
   ```
   Description:
   ```
   For faster reporting, the Billing service will read directly from the Orders database.
   ```

6. Create a second issue with the refuse text below. Expect **Related but not proven** and no comment.

   Summary:
   ```
   Add a read replica for the Orders database
   ```
   Description:
   ```
   Add a read replica for the Orders database.
   ```

7. In Rovo chat, ask the Overruled agent: `Why do services not share databases?`
8. Open the **Eval** tab and run the eval set.
9. For MCP, follow [MCP setup](#mcp-setup).

If the model is unavailable or out of quota, the app shows an error saying so. It does not fall back to prepared answers.

### MCP setup

Overruled exposes its decisions to MCP clients through the Forge Rovo MCP module, so a coding agent can check a planned change before it opens a ticket or a pull request.

Connection steps: **TBD.** Write these from a real client connected to the deployed app, including the server address, sign-in and client configuration.

| Tool | Give it | Get back |
| --- | --- | --- |
| `search_decisions` | Query text, optional status | Matching decisions with statement, approver, date, status and source link |
| `explain_decision` | Decision id | Statement, rationale, quoted evidence, what it supersedes or is superseded by, open conflicts |
| `check_conflict` | Text, optional issue key | State, `abstained`, findings with both quotes, and the reason |

`check_conflict` returns:

```
{ state: conflict | related | none,
  abstained: boolean,
  findings: [ { decisionId, approver, decisionQuote, itemQuote, url } ],
  reason: string }
```

Read it carefully: `none` with `abstained: true` means there is no proof either way. It is not permission to go ahead.

When an agent should call these tools: before creating a ticket that changes architecture, before opening a pull request that touches a named service, and when asked why something is built a certain way.

### Privacy

**Your issue and decision text leaves Atlassian.**

To extract decisions and check new work, Overruled sends issue text and decision text to Groq, a third-party model provider. Decision text comes from the Confluence pages and Jira comments the app reads. Text you pass to `check_conflict` for checking is handled the same way.

Decisions, findings, feedback and settings are stored in Forge storage.

Do not install Overruled on a site whose content you are not allowed to send to Groq.

## Devpost write-up draft

**Name:** Overruled

**Tagline:** Cite the decision, or stay quiet.

**Category:** Apps for Software Teams. **Bonus:** Atlassian MCP.

### The problem

Teams reopen rejected options, repeat failed experiments, and ship against old agreements. The reason behind a decision sits in one comment or one page that nobody searches. Engineering managers and tech leads carry the cost, and so does anyone who joined after the decision was made.

### What it does

Overruled records decisions made in Jira and Confluence, has a person confirm them, and checks new and edited issues against them. A conflict shows the decision and the ticket quoted side by side, with the approver and a link to the source.

It follows three rules. Cite or stay quiet: a quote that is not in its source word for word is thrown away. Measured, not claimed: it ships a labelled eval set. Decisions expire: each has a status and a review date, and stale or superseded ones never raise a Conflict.

The part we care most about is the refusal. A read replica for the Orders database touches the same system as a "no shared databases" decision without breaking it. Overruled shows Related, explains why, and posts no comment.

### How it is built

Overruled is a single Forge app.

- Jira and Confluence triggers put work on an async queue, and a queue consumer does the slow part.
- Retrieval uses normalized tags and keyword overlap, keeping at most five candidate decisions, so you can see why each was considered.
- A model served by Groq extracts decisions and classifies each candidate.
- Verification gates, including a verbatim quote check and a second "could both be true?" pass, decide whether a Conflict is allowed.
- Forge storage holds decisions, findings, feedback and settings.
- An issue panel and a global page are the interface.
- A Rovo agent with reusable actions and a Rovo MCP module provide conversational and agent access.

Modules shipped: TBD. Copy the final list from `app/manifest.yml`.

### MCP bonus

Tools: `search_decisions`, `explain_decision`, `check_conflict`. The check always returns `abstained` and `reason`, so an agent cannot mistake silence for approval. Agent guidance: `skill.md` (link TBD).

### Evaluation

60 labelled synthetic cases, split into 30 for development and 30 held out. On the held-out cases: precision TBD, recall TBD, false flag rate TBD, abstention rate TBD, evidence validity TBD. Insert the full comparison table from the Evaluation section above.

### How to test

Paste the nine steps from [Testing steps for judges](#testing-steps-for-judges), including both blocks of paste text.

### Limits

- Demo names, services and decisions are synthetic.
- The eval set is small and synthetic. It does not show production accuracy.
- Overruled only knows decisions that were captured and confirmed. "Nothing found" does not mean nobody ever decided it.
- Retrieval relies on tags and keywords, so a decision described in very different words can be missed.
- Issue and decision text is sent to Groq.
- Effect on rework or reopened decisions has not been measured.

### What is next

TBD. Fill in after the final eval run, starting from the failures it shows.

## Video script

Target length 4:40. Hard ceiling 4:45. Record the app running on the real platform, with no mockups and no copyrighted music. Keep non-Atlassian logos and brand names off screen, and use a plain terminal for MCP.

| Time | On screen | Voiceover |
| --- | --- | --- |
| 0:00 to 0:25 | A Confluence decision, then a Jira ticket that reverses it | "Teams decide things, forget why, and later decide the opposite. Search finds documents. Nothing checks new work against decisions." |
| 0:25 to 1:25 | Create the catch ticket live. Panel shows Conflict, both quotes, approver | "This ticket has Billing reading straight from the Orders database. Overruled found the decision against that, quoted it word for word, quoted the ticket, and named who approved it." |
| 1:25 to 2:00 | Create review task, then record an intentional override | "A conflict is not always a mistake. Send it for review, or override it on purpose. The new decision supersedes the old one, so the history stays complete." |
| 2:00 to 2:35 | With the original decision still active, create the read replica ticket. Panel shows Related, with the reason | "Same database, different question. A replica does not break the rule, so there is no flag and no comment. Overruled proves a conflict or stays quiet." |
| 2:35 to 3:10 | Ask the agent in Rovo chat why services do not share databases | "Ask why in Rovo and you get the decision, the reason, the approver and the source. If nothing is recorded, it says so." |
| 3:10 to 3:50 | Plain terminal MCP client checks a planned change against the deployed app | "Coding agents can check before they open a ticket or a pull request. And when there is no proof, the answer says it abstained. That is not a green light." |
| 3:50 to 4:20 | Eval results table | "On 30 held-out synthetic cases, precision was TBD and the false flag rate was TBD. You can run the same test inside the app." |
| 4:20 to 4:40 | Decision health page, then name and tagline | "For engineering managers tired of relitigating decisions. Overruled. Cite the decision, or stay quiet. The install link is in the description." |

Recording note: the override at 1:25 supersedes the decision that the replica and Rovo segments rely on. Record those two first, or reset the demo data before them.

## Check before publishing

- [ ] Every feature named here works on a clean second site. Cut what does not, especially the override flow, the stale sweep, health page counts, and Rovo actions beyond search and check.
- [ ] Every TBD is filled from a real run, or its line is removed.
- [ ] The paste text in steps 5 and 6 matches the demo data and returns the stated result repeatedly.
- [ ] The demo decision behind the Rovo question is loaded and confirmed.
- [ ] MCP tool names and response shape match the shipped app.
- [ ] The privacy section matches what is actually sent to Groq.
- [ ] The install link, demo video link and `skill.md` link resolve.
- [ ] The video is public and under 4:45.
