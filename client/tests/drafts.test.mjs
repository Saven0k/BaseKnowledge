import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDraft } from '../src/drafts.mjs';
const draft = { title: 'Практика', content: '<p>Не потерять изменения</p>', category: 'study', role: 'form', role_context: ['group-id'], status: 'draft', version: 4 };
test('draft recovery preserves content, audience and concurrency version', () => { assert.deepEqual(parseDraft(JSON.stringify(draft)), draft); });
test('damaged or invalid storage cannot replace a valid server article', () => { for (const value of [null, '{bad', 'null', '{}', JSON.stringify({ ...draft, role_context: 'group-id' }), JSON.stringify({ ...draft, version: '4' }), JSON.stringify({ ...draft, status: 'deleted' })]) assert.equal(parseDraft(value), null); });
