import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = await readFile(new URL('../src/api.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const dependency = pathToFileURL(require.resolve('@tanstack/react-query')).href;
const { api, queryClient } = await import(`data:text/javascript;base64,${Buffer.from(compiled.replace(/(['"])@tanstack\/react-query\1/, JSON.stringify(dependency))).toString('base64')}`);
const response = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

test('expired successful API reads share one renewal and retry with the renewed identity', async () => {
  const originalFetch = globalThis.fetch;
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const calls = []; const reads = new Map(); const user = { id: 'teacher-id', role: 'teacher', name: 'Teacher', email: 'teacher@example.com' };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (name, callback) => { assert.equal(name, 'opora-auth-refresh'); return callback(); } } } });
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url === '/api/auth/me') return response({ error: 'Expired' }, 401);
    if (url === '/api/auth/refresh') return response({ user });
    reads.set(url, (reads.get(url) || 0) + 1);
    return reads.get(url) === 1 ? response({ posts: [] }, 200, { 'X-Session-Expired': '1' }) : response({ posts: [{ id: 'private-teacher-post' }] });
  };
  try {
    const results = await Promise.all([api('/posts'), api('/posts?category=study')]);
    assert.equal(calls.filter((url) => url === '/api/auth/refresh').length, 1);
    assert.equal(calls.filter((url) => url === '/api/auth/me').length, 1);
    assert.ok(results.every((result) => result.posts[0].id === 'private-teacher-post'));
    assert.deepEqual(queryClient.getQueryData(['auth']), user);
  } finally { globalThis.fetch = originalFetch; if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator); else delete globalThis.navigator; queryClient.clear(); }
});

test('failed login never renews a session or repeats credential submission', async () => {
  const originalFetch = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url) => { calls.push(url); return response({ error: 'Неверный пароль' }, 401); };
  try { await assert.rejects(api('/auth/login', { method: 'POST', body: JSON.stringify({ email: 'wrong@example.com', password: 'wrong' }) }), /Неверный пароль/); assert.deepEqual(calls, ['/api/auth/login']); }
  finally { globalThis.fetch = originalFetch; queryClient.clear(); }
});
