import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as engine from '../index.js';

const dir = new URL('..', import.meta.url);

test('the entry point exports the contract', () => {
  for (const name of [
    'normalizeText', 'sha256Hex', 'adfToText', 'verifyQuote', 'normalizeTag', 'buildVocabulary', 'extractTags',
    'isStrongTag', 'hasDecisionLanguage', 'decisionId', 'effectiveStatus', 'confirm', 'reject', 'proposeOverride',
    'retrieveCandidates', 'classifyPrompt', 'secondPassPrompt', 'extractPrompt', 'parseClassification',
    'parseSecondPass', 'parseExtraction', 'applyGates', 'checkItem', 'contentHash', 'extractDecisions',
    'createGroqClient', 'LlmError', 'buildCommentAdf',
  ]) {
    assert.equal(typeof engine[name], 'function', name);
  }
  assert.equal(typeof engine.PROMPT_VERSION, 'string');
});

test('the engine imports only itself and node:crypto, with explicit extensions', () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const source = readFileSync(new URL(file, dir), 'utf8');
    for (const [, spec] of source.matchAll(/^(?:import|export)[^;]*?from '([^']+)';/gms)) {
      assert.match(spec, /^(\.\/[\w-]+\.js|node:crypto)$/, `${file}: ${spec}`);
    }
  }
});
