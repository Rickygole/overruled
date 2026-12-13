import test from 'node:test';
import assert from 'node:assert/strict';
import { pickIssueType } from '../pure.js';

const EPIC = { name: 'Epic', hierarchyLevel: 1 };
const STORY = { name: 'Story', hierarchyLevel: 0 };
const TASK = { name: 'Task', hierarchyLevel: 0 };
const SUBTASK = { name: 'Subtask', subtask: true, hierarchyLevel: -1 };

test('picks Task even when Epic is listed first', () => {
  assert.equal(pickIssueType([EPIC, SUBTASK, STORY, TASK]), TASK);
});

test('finds Task on a site in another language', () => {
  const aufgabe = { name: 'Aufgabe', untranslatedName: 'Task', hierarchyLevel: 0 };
  assert.equal(pickIssueType([STORY, aufgabe]), aufgabe);
});

test('without Task, picks an ordinary type before an Epic', () => {
  assert.equal(pickIssueType([EPIC, SUBTASK, STORY]), STORY);
});

test('never picks a subtask', () => {
  assert.equal(pickIssueType([EPIC, SUBTASK]), EPIC);
  assert.equal(pickIssueType([SUBTASK]), undefined);
});
