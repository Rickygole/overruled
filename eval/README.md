# Evaluation

The harness runs `checkItem` from `app/src/engine`, the same function the app runs, against a live model.

| File | What it is |
|---|---|
| `decisions.json` | The recorded decisions, split into development and test |
| `cases.dev.json` | 32 cases used for tuning |
| `cases.test.json` | 44 cases, locked before tuning |
| `LOCK.json` | Hashes of the test cases and decisions. The test refuses to run if they changed. |
| `results/` | One file per run, with every raw model reply |

## Run it

You need a free Groq API key in `.env` as `GROQ_API_KEY`, and `npm install` done in `app/`.

```sh
node --env-file=.env eval/run.mjs --split dev
node --env-file=.env eval/run.mjs --split test --final
```

The harness keeps to the free limits, so a first run takes about ten minutes. Replies are cached, and a
run that stops early picks up where it left off. The test split refuses to run twice for the same
prompt version.

## The four systems

- `keywordOnly`: flags the closest active decision that shares a specific name. No model.
- `llmAlone`: the model's label decides. No checks.
- `noSecondPass`: all checks except the last one.
- `full`: the app.

## Read this before quoting the numbers

- All cases are synthetic, and one person wrote and labelled them.
- 44 cases is a small set. One case moves recall or the false flag rate by several points.
- The table of synonyms in `tags.js` was written after the test was locked, with the development cases in view.
- The test run was stopped after seven cases and resumed. A reply timeout added to the app that day also
  counted the harness's own waits for the rate limit, so it was failing cases before the model answered.
  The timeout was turned off in the harness only. The engine, prompts, threshold and cases were not
  changed, and the replies already received were reused.
