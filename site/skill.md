# Overruled: guidance for agents

Overruled checks planned work against decisions a team has recorded from Jira and Confluence. It answers from
recorded decisions only. It quotes its evidence word for word, and it abstains when it cannot
prove a conflict.

Status: in development. The tools below are the planned interface. Check the tool list your MCP
client reports, and trust that over this file if they differ.

## Connect

External MCP access is off by default. A site or org admin enables it in Atlassian
Administration > Apps > Sites > (site) > Connected apps for Overruled. Endpoint
`https://mcp.atlassian.com/forge/2a6764b1-b1e8-46df-92e0-d4f100f5700d`, OAuth consent in the client.

## When to call each tool

### `check-conflict`

Call it before you:

- create a ticket that changes architecture, data ownership, a dependency, or a named service;
- open a pull request that touches a named service, database or integration;
- propose reversing something that looks deliberate.

Input: `text` (the planned change in plain words, under about 4,000 characters), and optionally
`issueKey` to check an existing issue.

Output:

```
{ summary, state: "conflict" | "related" | "none", abstained: boolean, reason: string,
  findings: [ { decisionId, approver, decisionQuote, itemQuote, url, stoppedBy } ] }
```

### `search-decisions`

Call it when you need to know what has been decided about a topic before you plan, or when a user
asks "did we decide anything about X?". Input: `query`, and optionally `status`.

### `explain-decision`

Call it when a user asks why something is built the way it is, or after `check-conflict` returns a
finding and you need the rationale. Input: `decisionId`.

## How to read the answer

- **`conflict`**: an active decision contradicts the planned work, and both quotes were verified
  word for word against their sources. Stop. Show the user both quotes, the approver and the link.
  Do not proceed without the user's explicit go-ahead.
- **`related`**: a decision touches the same system but a conflict was not proven. `reason` and each
  finding's `stoppedBy` say which check stopped it. Show the user the decision and the reason. A
  `stoppedBy` of `status` means the decision is superseded or past its review date.
- **`none` with `abstained: true`**: there is no proof either way. **It is not permission.** It can
  mean no decision was recorded, or that retrieval missed one written in different words. Say
  "Overruled found no recorded decision on this", never "this is approved" or "this is fine".
- **An error**: the model was rate-limited, out of quota, or returned bad output. Nothing was
  guessed. Report the error message. Do not treat it as `none`, and do not retry in a loop.

## Rules for agents

1. Quote, do not paraphrase. When you cite a decision, use `decisionQuote` exactly as returned and
   include `url`.
2. Never answer a "why did we decide" question from general knowledge. If no tool returns a
   decision, say "I have no recorded decision on that."
3. Always relay `abstained` and `reason` to the user.
4. Calls share a small daily model quota. Check once per planned change, not once per file.
5. Text you send to `check-conflict` is sent to Groq, a third-party model provider, for checking.
   Do not send secrets or content the user is not allowed to share.

Overruled is an independent hackathon entry, not affiliated with Atlassian. Jira and Confluence are
trademarks of Atlassian.
