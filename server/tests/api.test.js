const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/db');
const { seed, accounts } = require('../src/seed');
const { createFirstAdmin } = require('../src/create-admin');
const { excerpt } = require('../src/content');

const secret = 'test-secret-with-at-least-32-characters';
const postBody = overrides => ({ title: 'Тестовая инструкция', content: '<p>Полезный материал.</p>', role: 'all', role_context: [], status: 'draft', category: 'study', ...overrides });

test('excerpts preserve word boundaries between HTML blocks', () => {
  assert.equal(excerpt('<h2>Заголовок</h2><p>Текст<br>на двух строках</p>'), 'Заголовок Текст на двух строках');
});

async function fixture(t, options = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseknowledge-api-'));
  const db = createDatabase(path.join(tempDir, 'test.db'));
  seed(db, 4);
  const app = createApp({ db, uploadDir: path.join(tempDir, 'uploads'), secret, bcryptCost: 4, ...options });
  const server = await new Promise(resolve => { const value = app.listen(0, '127.0.0.1', () => resolve(value)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
    assert.ok(path.resolve(tempDir).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
  function client() {
    const cookies = new Map();
    const request = async (endpoint, { method = 'GET', body, headers = {} } = {}) => {
      const isForm = body instanceof FormData;
      const response = await fetch(base + endpoint, {
        method, headers: { ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}), Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; '), ...headers },
        body: body ? isForm ? body : JSON.stringify(body) : undefined,
      });
      for (const entry of response.headers.getSetCookie()) {
        const pair = entry.split(';')[0], index = pair.indexOf('=');
        cookies.set(pair.slice(0, index), pair.slice(index + 1));
      }
      const raw = await response.text();
      let data;
      try { data = JSON.parse(raw); } catch { data = raw; }
      return { status: response.status, body: data, response };
    };
    const login = async role => {
      const account = accounts.find(user => user.role === role);
      const result = await request('/api/auth/login', { method: 'POST', body: { email: account.email, password: account.password } });
      assert.equal(result.status, 200);
      return result;
    };
    return { request, login, cookies };
  }
  return { db, client, base, tempDir };
}

test('public health/references and API authorization boundaries', async t => {
  const { client } = await fixture(t);
  const guest = client();
  assert.deepEqual((await guest.request('/api/health')).body, { ok: true, database: 'ok' });
  assert.equal((await guest.request('/api/references')).body.cities[0].id, 'kazan');
  for (const endpoint of ['/api/users', '/api/stats', '/api/auth/me']) assert.equal((await guest.request(endpoint)).status, 401);
  assert.equal((await guest.request('/api/posts', { method: 'POST', body: postBody() })).status, 401);
  assert.equal((await guest.request('/api/references/cities', { method: 'POST', body: { name: 'Город' } })).status, 401);
  assert.equal((await guest.request('/api/missing')).status, 404);
});

test('authentication uses HttpOnly cookies, hashes and never returns passwords', async t => {
  const { client, db } = await fixture(t);
  const admin = client(), login = await admin.login('admin');
  for (const cookie of login.response.headers.getSetCookie()) {
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Path=\//);
  }
  assert.equal(login.body.user.password, undefined);
  assert.match(db.prepare("SELECT password FROM users WHERE role='admin'").get().password, /^\$2b\$/);
  assert.equal((await admin.request('/api/auth/me')).body.user.role, 'admin');
  const users = await admin.request('/api/users');
  assert.equal(users.body.users.length, 4);
  assert.ok(users.body.users.every(user => !('password' in user) && !('countVisit' in user)));
});

test('teacher content and drafts cannot leak through list, query filters or detail', async t => {
  const { client } = await fixture(t);
  const guest = client(), student = client(), teacher = client(), editor = client();
  await student.login('student'); await teacher.login('teacher'); await editor.login('editor');
  for (const user of [guest, student]) {
    const list = (await user.request('/api/posts?limit=100')).body.posts;
    assert.ok(list.every(post => post.role !== 'teacher' && post.status === 'published'));
    assert.equal((await user.request('/api/posts/demo-teacher')).status, 404);
    assert.equal((await user.request('/api/posts/demo-draft')).status, 404);
    assert.equal((await user.request('/api/posts?role=teacher')).body.total, 0);
    assert.equal((await user.request('/api/posts?status=draft')).body.total, 0);
  }
  assert.equal((await teacher.request('/api/posts/demo-teacher')).status, 200);
  assert.equal((await teacher.request('/api/posts/demo-draft')).status, 404);
  assert.equal((await teacher.request('/api/posts', { method: 'POST', body: postBody() })).status, 403);
  assert.equal((await editor.request('/api/posts/demo-draft')).status, 200);
  assert.equal((await editor.request('/api/users')).status, 403);
});

test('editor workflow sanitizes content, preserves original creation date and prevents lost updates', async t => {
  const { client } = await fixture(t);
  const editor = client(), guest = client(); await editor.login('editor');
  const original = postBody({ content: '<p onclick="evil()">Безопасно<script>alert(1)</script><img src=x onerror=evil()></p><a href="javascript:alert(1)">ссылка</a><a href="https://example.com">сайт</a>' });
  const created = await editor.request('/api/posts', { method: 'POST', body: original });
  assert.equal(created.status, 201);
  let post = created.body.post;
  assert.doesNotMatch(post.content, /script|onclick|onerror|javascript:|<img/i);
  assert.match(post.content, /noopener noreferrer/);
  assert.equal((await guest.request(`/api/posts/${post.id}`)).status, 404);
  const updated = await editor.request(`/api/posts/${post.id}`, { method: 'PUT', body: { ...post, title: 'Обновлённая инструкция', version: 1 } });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.post.version, 2);
  assert.equal(updated.body.post.date_created, post.date_created);
  const conflict = await editor.request(`/api/posts/${post.id}`, { method: 'PUT', body: { ...post, version: 1 } });
  assert.equal(conflict.status, 409); assert.equal(conflict.body.code, 'VERSION_CONFLICT');
  let revisions = (await editor.request(`/api/posts/${post.id}/revisions`)).body.revisions;
  assert.equal(revisions.length, 1); assert.equal(revisions[0].post.title, post.title);
  const restored = await editor.request(`/api/posts/${post.id}/restore`, { method: 'POST', body: { revisionId: revisions[0].id, version: 2 } });
  assert.equal(restored.status, 200); post = restored.body.post;
  assert.equal(post.title, original.title); assert.equal(post.version, 3);
  const reviewed = await editor.request(`/api/posts/${post.id}/status`, { method: 'PATCH', body: { status: 'review', version: 3 } });
  assert.equal(reviewed.body.post.version, 4);
  assert.equal((await guest.request(`/api/posts/${post.id}`)).status, 404);
  const published = await editor.request(`/api/posts/${post.id}/status`, { method: 'PATCH', body: { status: 'published', version: 4 } });
  assert.equal(published.body.post.version, 5);
  assert.equal((await guest.request(`/api/posts/${post.id}`)).status, 200);
  revisions = (await editor.request(`/api/posts/${post.id}/revisions`)).body.revisions;
  assert.equal(revisions.length, 4);
  assert.equal((await guest.request(`/api/posts/${post.id}/revisions`)).status, 401);
});

test('uploads reject disguised HTML/SVG, protect private covers and restore replaced cover', async t => {
  const { client } = await fixture(t);
  const editor = client(), guest = client(); await editor.login('editor');
  function form(file, overrides = {}) {
    const data = new FormData();
    for (const [key, value] of Object.entries(postBody(overrides))) {
      if (['title', 'content', 'role', 'role_context', 'status', 'category', 'version'].includes(key)) data.append(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
    }
    data.append('file', file, '../../unsafe.png');
    return data;
  }
  for (const file of [new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), new Blob(['<svg></svg>'], { type: 'image/svg+xml' })]) {
    assert.equal((await editor.request('/api/posts', { method: 'POST', body: form(file) })).status, 400);
  }
  assert.equal((await editor.request('/api/posts', { method: 'POST', body: form(new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' })) })).status, 413);
  const png = new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ZkAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' });
  const created = await editor.request('/api/posts', { method: 'POST', body: form(png) });
  assert.equal(created.status, 201);
  const post = created.body.post;
  assert.match(post.image_path, /^\/uploads\/[a-f0-9-]+\.png$/);
  assert.equal((await guest.request(post.image_path)).status, 404);
  assert.equal((await editor.request(post.image_path)).status, 200);
  const updated = await editor.request(`/api/posts/${post.id}`, { method: 'PUT', body: form(png, { ...post, version: 1 }) });
  assert.equal(updated.status, 200); assert.notEqual(updated.body.post.image_path, post.image_path);
  const revisions = (await editor.request(`/api/posts/${post.id}/revisions`)).body.revisions;
  const restored = await editor.request(`/api/posts/${post.id}/restore`, { method: 'POST', body: { revisionId: revisions[0].id, version: 2 } });
  assert.equal(restored.body.post.image_path, post.image_path);
  assert.equal((await editor.request('/uploads/package.json')).status, 404);
  const claims = jwt.decode(editor.cookies.get('bk_access'));
  const expiredAccess = jwt.sign({ type: 'access', sid: claims.sid }, secret, { issuer: 'baseknowledge', audience: 'baseknowledge-web', subject: claims.sub, expiresIn: -1 });
  const currentRefresh = editor.cookies.get('bk_refresh');
  editor.cookies.set('bk_access', expiredAccess);
  assert.equal((await editor.request(post.image_path)).status, 200);
  assert.equal((await editor.request(post.image_path, { method: 'HEAD' })).status, 200);
  editor.cookies.set('bk_refresh', 'invalid-token');
  assert.equal((await editor.request(post.image_path)).status, 404);
  editor.cookies.set('bk_refresh', currentRefresh);
  await editor.request('/api/auth/logout', { method: 'POST' });
  editor.cookies.set('bk_access', expiredAccess); editor.cookies.set('bk_refresh', currentRefresh);
  assert.equal((await editor.request(post.image_path)).status, 404);
});

test('expired access can refresh; refresh rotation detects replay and logout revokes access', async t => {
  const { client } = await fixture(t);
  const user = client(); await user.login('teacher');
  const claims = jwt.decode(user.cookies.get('bk_access'));
  user.cookies.set('bk_access', jwt.sign({ type: 'access', sid: claims.sid }, secret, { issuer: 'baseknowledge', audience: 'baseknowledge-web', subject: claims.sub, expiresIn: -1 }));
  assert.equal((await user.request('/api/auth/me')).status, 401);
  const expiredContent = await user.request('/api/posts/demo-teacher');
  assert.equal(expiredContent.status, 404);
  assert.equal(expiredContent.response.headers.get('x-session-expired'), '1');
  const oldRefresh = user.cookies.get('bk_refresh');
  assert.equal((await user.request('/api/auth/refresh', { method: 'POST' })).status, 200);
  assert.notEqual(user.cookies.get('bk_refresh'), oldRefresh);
  assert.equal((await user.request('/api/auth/me')).status, 200);
  assert.equal((await user.request('/api/posts/demo-teacher')).status, 200);
  const replay = client(); replay.cookies.set('bk_refresh', oldRefresh);
  assert.equal((await replay.request('/api/auth/refresh', { method: 'POST' })).status, 401);
  assert.equal((await user.request('/api/auth/me')).status, 401);
  await user.login('teacher');
  const access = user.cookies.get('bk_access');
  assert.equal((await user.request('/api/auth/logout', { method: 'POST' })).status, 204);
  user.cookies.set('bk_access', access);
  assert.equal((await user.request('/api/auth/me')).status, 401);
});

test('changing roles/passwords revokes sessions and last admin cannot be removed', async t => {
  const { client, db } = await fixture(t);
  const admin = client(), teacher = client(); await admin.login('admin'); await teacher.login('teacher');
  const user = db.prepare("SELECT * FROM users WHERE role='teacher'").get();
  const updated = await admin.request(`/api/users/${user.id}`, { method: 'PUT', body: { email: user.email, name: user.name, role: 'editor' } });
  assert.equal(updated.status, 200);
  assert.equal((await teacher.request('/api/auth/me')).status, 401);
  await teacher.login('teacher');
  assert.equal((await teacher.request('/api/auth/me')).body.user.role, 'editor');
  const currentAdmin = db.prepare("SELECT * FROM users WHERE role='admin'").get();
  assert.equal((await admin.request(`/api/users/${currentAdmin.id}`, { method: 'DELETE' })).status, 409);
  assert.equal((await admin.request(`/api/users/${currentAdmin.id}`, { method: 'PUT', body: { ...currentAdmin, password: undefined, role: 'student' } })).status, 409);
});

test('concurrent user creation cannot duplicate email and validation rejects weak passwords', async t => {
  const { client, db } = await fixture(t);
  const admin = client(); await admin.login('admin');
  const body = { email: 'new@baseknowledge.dev', name: 'Новый пользователь', role: 'student', password: 'StrongPassword2026!' };
  const results = await Promise.all([1, 2].map(() => admin.request('/api/users', { method: 'POST', body })));
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE email=?').get(body.email).n, 1);
  assert.equal((await admin.request('/api/users', { method: 'POST', body: { ...body, email: 'other@example.com', password: 'short' } })).status, 400);
  assert.equal((await admin.request('/api/users', { method: 'POST', body: { ...body, role: 'root', email: 'other@example.com' } })).status, 400);
});

test('password changes during asynchronous login cannot create a session using the old password', async t => {
  const { client, db } = await fixture(t);
  const originalCompare = bcrypt.compare;
  try {
    bcrypt.compare = async (password, capturedHash) => {
      db.prepare("UPDATE users SET password=? WHERE role='teacher'").run(bcrypt.hashSync('NewPassword2026!', 4));
      return originalCompare(password, capturedHash);
    };
    const teacher = accounts.find(user => user.role === 'teacher');
    const result = await client().request('/api/auth/login', { method: 'POST', body: { email: teacher.email, password: teacher.password } });
    assert.equal(result.status, 401);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
  } finally { bcrypt.compare = originalCompare; }
});

test('login rate limit blocks repeated guesses and cross-site mutations are rejected', async t => {
  const { client } = await fixture(t, { loginLimit: 2 });
  const guest = client();
  const login = { method: 'POST', body: { email: 'unknown@example.com', password: 'WrongPassword2026!' } };
  assert.equal((await guest.request('/api/auth/login', login)).status, 401);
  assert.equal((await guest.request('/api/auth/login', login)).status, 401);
  const blocked = await guest.request('/api/auth/login', login);
  assert.equal(blocked.status, 429); assert.ok(blocked.response.headers.get('retry-after'));
  assert.equal((await guest.request('/api/auth/login', { ...login, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await guest.request('/api/visits', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
});

test('Russian search, contextual personalization, pagination and SQL injection boundaries', async t => {
  const { client } = await fixture(t);
  const guest = client();
  const lower = (await guest.request('/api/posts?q=' + encodeURIComponent('добро пожаловать'))).body;
  const upper = (await guest.request('/api/posts?q=' + encodeURIComponent('ДОБРО ПОЖАЛОВАТЬ'))).body;
  assert.equal(lower.total, 1); assert.deepEqual(lower.posts.map(post => post.id), upper.posts.map(post => post.id));
  const personalized = (await guest.request('/api/posts?audience=student&city=moscow&group=is-21&limit=100')).body.posts;
  assert.ok(personalized.some(post => post.id === 'demo-start'));
  assert.ok(personalized.some(post => post.id === 'demo-moscow'));
  assert.ok(personalized.some(post => post.id === 'demo-is21'));
  assert.ok(personalized.every(post => post.role !== 'teacher'));
  assert.equal((await guest.request('/api/posts?audience=all')).status, 200);
  assert.equal((await guest.request('/api/posts?role=city&context=moscow')).body.total, 1);
  assert.equal((await guest.request('/api/posts?page=-1')).status, 400);
  assert.equal((await guest.request('/api/posts?limit=500')).status, 400);
  assert.equal((await guest.request('/api/posts?q=' + encodeURIComponent("' OR 1=1 --"))).body.total, 0);
  assert.equal((await guest.request('/api/posts?limit=2')).body.posts.length, 2);
});

test('reference integrity, visit deduplication and audit statistics', async t => {
  const { client } = await fixture(t);
  const admin = client(), guest = client(); await admin.login('admin');
  assert.equal((await admin.request('/api/references/cities/moscow', { method: 'DELETE' })).status, 409);
  assert.equal((await admin.request('/api/references/groups/is-21', { method: 'DELETE' })).status, 409);
  const created = await admin.request('/api/references/cities', { method: 'POST', body: { name: 'Тестовый город' } });
  assert.equal(created.status, 201);
  assert.equal((await admin.request(`/api/references/cities/${created.body.reference.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await admin.request('/api/references/sessions', { method: 'POST', body: { name: 'x' } })).status, 404);
  assert.equal((await guest.request('/api/visits', { method: 'POST' })).body.recorded, true);
  assert.equal((await guest.request('/api/visits', { method: 'POST' })).body.recorded, false);
  const stats = (await admin.request('/api/stats')).body;
  assert.equal(stats.visits, 1); assert.equal(stats.posts, 13); assert.equal(stats.drafts, 1); assert.equal(stats.review, 1);
  assert.ok(stats.recentAudit.some(entry => entry.action === 'cities.create'));
});

test('legacy migration preserves ids/content, hashes plaintext and is idempotent', async t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseknowledge-api-legacy-'));
  const filename = path.join(tempDir, 'legacy.db');
  let db, server;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    if (db?.open) db.close();
    assert.ok(path.resolve(tempDir).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
  const original = new Database(filename);
  original.exec(`CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT,password TEXT,countVisit INTEGER,role TEXT);
    CREATE TABLE posts (id TEXT PRIMARY KEY,title TEXT,content TEXT,role TEXT,role_context TEXT,status TEXT,date_created TEXT,image_path TEXT);
    CREATE TABLE cities (id TEXT PRIMARY KEY,name TEXT);
    INSERT INTO cities VALUES ('moscow','Москва');
    INSERT INTO users VALUES ('legacy-user','legacy@example.com','old-password',42,'UNKNOWN');
    INSERT INTO posts VALUES ('legacy-post','Старый материал','<p onclick="x()">Текст<script>alert(1)</script></p>','city','["Москва","Неизвестный город"]','1','12.06.2025','null');`);
  original.close();
  db = createDatabase(filename);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get('legacy-user');
  assert.equal(user.countVisit, 42); assert.equal(user.role, 'student'); assert.equal(user.legacy_role, 'UNKNOWN');
  assert.ok(await bcrypt.compare('old-password', user.password));
  const row = db.prepare('SELECT * FROM posts WHERE id=?').get('legacy-post');
  assert.equal(row.status, 'published'); assert.equal(row.content, '<p onclick="x()">Текст<script>alert(1)</script></p>');
  assert.equal(row.date_created, '12.06.2025'); assert.equal(row.version, 1);
  assert.equal(row.image_path, null);
  assert.deepEqual(JSON.parse(row.role_context), ['moscow', 'Неизвестный город']);
  assert.equal(fs.readdirSync(tempDir).filter(file => file.includes('before-upgrade')).length, 1);
  const app = createApp({ db, uploadDir: path.join(tempDir, 'uploads'), secret, bcryptCost: 4 });
  server = await new Promise(resolve => { const value = app.listen(0, '127.0.0.1', () => resolve(value)); });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/posts/legacy-post`);
  const result = await response.json();
  assert.doesNotMatch(result.post.content, /onclick|script/);
  await new Promise(resolve => server.close(resolve));
  db.close();
  db = createDatabase(filename);
  assert.equal(db.prepare('SELECT password FROM users WHERE id=?').get('legacy-user').password, user.password);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM posts').get().n, 1);
  db.close();
});

test('production requires a secret and explicit first-admin bootstrap validates/refuses repetition', t => {
  assert.throws(() => createApp({ nodeEnv: 'production', secret: 'too-short' }), /JWT_SECRET/);
  const db = createDatabase(':memory:'); t.after(() => db.close());
  assert.throws(() => createFirstAdmin(db, { email: 'bad', name: 'Имя', password: 'StrongPassword!' }), /ADMIN_EMAIL/);
  assert.throws(() => createFirstAdmin(db, { email: 'admin@example.com', name: 'Имя', password: 'short' }), /ADMIN_PASSWORD/);
  const user = createFirstAdmin(db, { email: ' Admin@Example.com ', name: 'Администратор', password: 'StrongPassword2026!' });
  assert.equal(user.email, 'admin@example.com'); assert.equal(user.role, 'admin'); assert.equal(user.password, undefined);
  assert.ok(bcrypt.compareSync('StrongPassword2026!', db.prepare('SELECT password FROM users').get().password));
  assert.throws(() => createFirstAdmin(db, { email: 'other@example.com', name: 'Имя', password: 'StrongPassword2026!' }), /уже существует/);
});

test('seed never overwrites edits or passwords when run repeatedly', t => {
  const db = createDatabase(':memory:'); t.after(() => db.close());
  seed(db, 4);
  db.prepare('UPDATE posts SET title=? WHERE id=?').run('Редактор изменил заголовок', 'demo-start');
  const before = db.prepare("SELECT password FROM users WHERE role='admin'").get().password;
  seed(db, 4);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM posts').get().n, 13);
  assert.equal(db.prepare("SELECT title FROM posts WHERE id='demo-start'").get().title, 'Редактор изменил заголовок');
  assert.equal(db.prepare("SELECT password FROM users WHERE role='admin'").get().password, before);
});
