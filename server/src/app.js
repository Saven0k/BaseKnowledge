const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { createDatabase, roles } = require('./db/db');
const { cleanContent, excerpt } = require('./content');

const audiences = ['all', 'student', 'teacher', 'city', 'form'];
const statuses = ['draft', 'review', 'published'];
const referenceTypes = ['cities', 'groups', 'specialities', 'roles'];
const accessSeconds = 15 * 60;
const refreshSeconds = 7 * 24 * 60 * 60;
const hash = value => createHash('sha256').update(value).digest('hex');
const userView = user => ({ id: user.id, email: user.email, name: user.name, role: user.role });
const fail = (status, message, code) => { throw Object.assign(new Error(message), { status, code }); };
const asyncRoute = handler => (req, res, next) => Promise.resolve().then(() => handler(req, res)).catch(next);
const text = (value, max, label) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400, `Некорректное поле: ${label}`);
  return value.trim();
};

function createApp(options = {}) {
  const production = (options.nodeEnv || process.env.NODE_ENV) === 'production';
  const secret = options.secret || process.env.JWT_SECRET || (production ? '' : randomBytes(48).toString('hex'));
  if (secret.length < 32) throw new Error('JWT_SECRET должен содержать минимум 32 символа.');
  const appOrigin = options.origin || process.env.APP_ORIGIN || (production ? 'http://localhost:5000' : 'http://localhost:5173');
  const db = options.db || createDatabase(options.dbPath);
  const uploadDir = path.resolve(options.uploadDir || process.env.UPLOAD_DIR || path.join(__dirname, 'uploads'));
  fs.mkdirSync(uploadDir, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.locals.db = db;
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if ((req.get('origin') && req.get('origin') !== appOrigin) || req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'Запрос с этого сайта запрещён.' });
    }
    next();
  });
  app.use(cors({ origin: appOrigin, credentials: true, exposedHeaders: ['X-Session-Expired'] }));
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    req.cookies = {};
    for (const pair of (req.headers.cookie || '').split(';')) {
      const index = pair.indexOf('=');
      if (index > 0) {
        try { req.cookies[pair.slice(0, index).trim()] = decodeURIComponent(pair.slice(index + 1)); } catch { /* Ignore malformed cookie values. */ }
      }
    }
    const token = verify(req.cookies.bk_access, 'access');
    if (token) {
      const session = db.prepare('SELECT * FROM sessions WHERE id=? AND user_id=? AND revoked=0 AND expires_at>?').get(token.sid, token.sub, Date.now());
      if (session) req.user = db.prepare('SELECT * FROM users WHERE id=?').get(token.sub);
    }
    const privateImage = req.path.startsWith('/uploads/') && ['GET', 'HEAD'].includes(req.method);
    if (!req.user && (privateImage || (req.method === 'GET' && req.path.startsWith('/api')))) {
      const refresh = verify(req.cookies.bk_refresh, 'refresh');
      if (refresh) {
        const session = db.prepare('SELECT * FROM sessions WHERE id=? AND user_id=? AND revoked=0 AND expires_at>?').get(refresh.sid, refresh.sub, Date.now());
        if (session && session.refresh_hash === hash(req.cookies.bk_refresh)) {
          if (privateImage) req.user = db.prepare('SELECT * FROM users WHERE id=?').get(refresh.sub);
          else res.set('X-Session-Expired', '1');
        }
      }
    }
    next();
  });

  function verify(token, type) {
    try {
      const claims = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: 'baseknowledge', audience: 'baseknowledge-web' });
      return claims.type === type && typeof claims.sub === 'string' && typeof claims.sid === 'string' ? claims : null;
    } catch { return null; }
  }
  const cookieOptions = { httpOnly: true, secure: production, sameSite: 'strict', path: '/' };
  function tokens(res, user, sessionId) {
    const sign = (type, seconds) => jwt.sign({ type, sid: sessionId }, secret, { algorithm: 'HS256', issuer: 'baseknowledge', audience: 'baseknowledge-web', subject: user.id, jwtid: randomUUID(), expiresIn: seconds });
    const refresh = sign('refresh', refreshSeconds);
    db.prepare('UPDATE sessions SET refresh_hash=?,expires_at=? WHERE id=?').run(hash(refresh), Date.now() + refreshSeconds * 1000, sessionId);
    res.cookie('bk_access', sign('access', accessSeconds), { ...cookieOptions, maxAge: accessSeconds * 1000 });
    res.cookie('bk_refresh', refresh, { ...cookieOptions, maxAge: refreshSeconds * 1000 });
  }
  const requireRole = (...allowed) => (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Войдите в аккаунт.' });
    if (allowed.length && !allowed.includes(req.user.role)) return res.status(403).json({ error: 'Недостаточно прав.' });
    next();
  };
  const editor = requireRole('editor', 'admin');
  const admin = requireRole('admin');
  const audit = (user, action, id) => db.prepare('INSERT INTO audit (id,actor,action,entity_id,created_at) VALUES (?,?,?,?,?)').run(randomUUID(), user.name, action, id, new Date().toISOString());
  const attempts = new Map();
  // shortcut: login limits are process-local; use shared limits before running multiple API replicas.
  const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), options.bcryptCost || 12);
  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const email = text(req.body.email, 254, 'email').toLowerCase();
    const password = req.body.password;
    if (typeof password !== 'string' || !password.length || Buffer.byteLength(password) > 72) fail(400, 'Некорректный пароль.');
    const key = `${req.ip}:${email}`;
    const now = Date.now();
    for (const [entry, value] of attempts) if (value.until < now) attempts.delete(entry);
    for (const [bucket, limit] of [[key, options.loginLimit || 8], [req.ip, 40]]) {
      const entry = attempts.get(bucket) || { count: 0, until: now + 15 * 60 * 1000 };
      if (entry.count >= limit || attempts.size >= 10000) { res.set('Retry-After', Math.ceil((entry.until - now) / 1000)); fail(429, 'Слишком много попыток. Попробуйте позже.'); }
      entry.count += 1;
      attempts.set(bucket, entry);
    }
    const user = db.prepare('SELECT * FROM users WHERE lower(email)=?').get(email);
    const valid = await bcrypt.compare(password, user?.password || dummyHash);
    if (!valid || !user) fail(401, 'Неверный email или пароль.');
    const current = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    if (!current || current.password !== user.password) fail(401, 'Учётная запись изменилась. Войдите снова.');
    attempts.delete(key);
    const ipAttempt = attempts.get(req.ip);
    if (ipAttempt) ipAttempt.count = Math.max(0, ipAttempt.count - 1);
    const id = randomUUID();
    db.prepare('DELETE FROM sessions WHERE expires_at<?').run(now);
    db.prepare('INSERT INTO sessions (id,user_id,refresh_hash,expires_at) VALUES (?,?,?,?)').run(id, user.id, '', now + refreshSeconds * 1000);
    tokens(res, current, id);
    res.json({ user: userView(current) });
  }));
  app.get('/api/auth/me', requireRole(), (req, res) => res.json({ user: userView(req.user) }));
  app.post('/api/auth/refresh', asyncRoute((req, res) => {
    const token = verify(req.cookies.bk_refresh, 'refresh');
    if (!token) fail(401, 'Сессия истекла. Войдите снова.');
    const session = db.prepare('SELECT * FROM sessions WHERE id=? AND user_id=?').get(token.sid, token.sub);
    if (!session || session.revoked || session.expires_at <= Date.now()) fail(401, 'Сессия истекла. Войдите снова.');
    if (session.refresh_hash !== hash(req.cookies.bk_refresh)) {
      db.prepare('UPDATE sessions SET revoked=1 WHERE id=?').run(session.id);
      fail(401, 'Сессия отозвана. Войдите снова.');
    }
    const user = db.prepare('SELECT * FROM users WHERE id=?').get(token.sub);
    if (!user) fail(401, 'Сессия истекла.');
    tokens(res, user, session.id);
    res.json({ user: userView(user) });
  }));
  app.post('/api/auth/logout', (req, res) => {
    const token = verify(req.cookies.bk_refresh, 'refresh') || verify(req.cookies.bk_access, 'access');
    if (token) db.prepare('UPDATE sessions SET revoked=1 WHERE id=? AND user_id=?').run(token.sid, token.sub);
    res.clearCookie('bk_access', cookieOptions);
    res.clearCookie('bk_refresh', cookieOptions);
    res.sendStatus(204);
  });

  function publicPost(row) {
    return { id: row.id, title: row.title || 'Без названия', content: cleanContent(row.content || ''), excerpt: excerpt(row.content || ''), role: row.role,
      role_context: JSON.parse(row.role_context || '[]'), status: row.status, category: row.category, author: row.author,
      date_created: row.date_created, updated_at: row.updated_at, image_path: row.image_path ? `/uploads/${path.posix.basename(row.image_path)}` : null, version: row.version };
  }
  function visible(row, user) {
    if (['editor', 'admin'].includes(user?.role)) return true;
    return row.status === 'published' && (row.role !== 'teacher' || user?.role === 'teacher');
  }
  function findPost(id) {
    const row = db.prepare('SELECT * FROM posts WHERE id=?').get(id);
    if (!row) fail(404, 'Материал не найден.');
    return row;
  }
  function validatePost(body) {
    const title = text(body.title, 180, 'заголовок');
    const content = cleanContent(text(body.content, 200000, 'содержание'));
    if (!excerpt(content)) fail(400, 'Добавьте текст материала.');
    const role = body.role || 'all';
    const status = body.status || 'draft';
    if (!audiences.includes(role) || !statuses.includes(status)) fail(400, 'Некорректная аудитория или статус.');
    let contexts = body.role_context ?? [];
    if (typeof contexts === 'string') {
      try { contexts = JSON.parse(contexts); } catch { fail(400, 'Контекст должен быть JSON-массивом.'); }
    }
    if (!Array.isArray(contexts) || contexts.length > 30 || contexts.some(value => typeof value !== 'string' || value.length > 100)) fail(400, 'Некорректный контекст.');
    if (['city', 'form'].includes(role) && !contexts.length) fail(400, 'Укажите контекст аудитории.');
    return { title, content, role, role_context: JSON.stringify([...new Set(contexts)]), status, category: text(body.category || 'study', 80, 'категория') };
  }
  function versionCheck(row, version) {
    if (!Number.isSafeInteger(version) || version < 1) fail(400, 'Укажите версию материала.');
    if (row.version !== version) fail(409, 'Материал изменён другим редактором. Обновите страницу перед сохранением.', 'VERSION_CONFLICT');
  }
  function recordRevision(row, user) {
    db.prepare('INSERT INTO revisions (id,post_id,snapshot,version,author,created_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), row.id, JSON.stringify(row), row.version, user.name, new Date().toISOString());
  }
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 250000, parts: 11 } });
  function saveImage(file) {
    if (!file) return null;
    const b = file.buffer;
    let extension;
    if (file.mimetype === 'image/png' && b.length >= 24 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && b.toString('ascii', 12, 16) === 'IHDR') extension = 'png';
    else if (file.mimetype === 'image/jpeg' && b.length >= 4 && b[0] === 255 && b[1] === 216 && b[b.length - 2] === 255 && b[b.length - 1] === 217) extension = 'jpg';
    else if (file.mimetype === 'image/webp' && b.length >= 16 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') extension = 'webp';
    else fail(400, 'Допустимы изображения PNG, JPEG или WebP с корректным содержимым.');
    const name = `${randomUUID()}.${extension}`;
    fs.writeFileSync(path.join(uploadDir, name), b, { flag: 'wx' });
    return name;
  }

  app.get('/api/posts', asyncRoute((req, res) => {
    const page = Number(req.query.page || 1), limit = Number(req.query.limit || 12);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) fail(400, 'Некорректная пагинация.');
    const conditions = [], params = [];
    if (!['editor', 'admin'].includes(req.user?.role)) {
      conditions.push("status='published'");
      if (req.user?.role !== 'teacher') conditions.push("role!='teacher'");
    }
    for (const field of ['role', 'status', 'category']) {
      if (req.query[field]) {
        if (typeof req.query[field] !== 'string' || (field === 'role' && !audiences.includes(req.query[field])) || (field === 'status' && !statuses.includes(req.query[field]))) fail(400, 'Некорректный фильтр.');
        conditions.push(`${field}=?`); params.push(req.query[field]);
      }
    }
    if (req.query.q) {
      const query = text(req.query.q, 200, 'поиск').toLocaleLowerCase('ru').replace(/[\\%_]/g, '\\$&');
      conditions.push("(casefold(title) LIKE ? ESCAPE '\\' OR casefold(content) LIKE ? ESCAPE '\\')"); params.push(`%${query}%`, `%${query}%`);
    }
    if (req.query.context) {
      const context = text(req.query.context, 100, 'контекст');
      conditions.push('EXISTS (SELECT 1 FROM json_each(posts.role_context) WHERE value=?)'); params.push(context);
    }
    if (req.query.audience && req.query.audience !== 'all') {
      if (!['student', 'teacher'].includes(req.query.audience)) fail(400, 'Некорректная аудитория.');
      const city = req.query.city ? text(req.query.city, 100, 'город') : '';
      const group = req.query.group ? text(req.query.group, 100, 'группа') : '';
      conditions.push(`(role='all' OR (role=? AND (json_array_length(role_context)=0 OR EXISTS (SELECT 1 FROM json_each(posts.role_context) WHERE value=?)))
        OR (role='city' AND EXISTS (SELECT 1 FROM json_each(posts.role_context) WHERE value=?))
        OR (role='form' AND EXISTS (SELECT 1 FROM json_each(posts.role_context) WHERE value=?)))`);
      params.push(req.query.audience, group, city, group);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) AS total FROM posts${where}`).get(...params).total;
    const posts = db.prepare(`SELECT * FROM posts${where} ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit).map(publicPost);
    res.json({ posts, total, page, pages: Math.ceil(total / limit) });
  }));
  app.get('/api/posts/:id', asyncRoute((req, res) => {
    const row = findPost(req.params.id);
    if (!visible(row, req.user)) fail(404, 'Материал не найден.');
    res.json({ post: publicPost(row) });
  }));
  app.post('/api/posts', editor, upload.single('file'), asyncRoute((req, res) => {
    const post = validatePost(req.body);
    const image = saveImage(req.file);
    const id = randomUUID(), now = new Date().toISOString();
    try {
      db.transaction(() => {
        db.prepare('INSERT INTO posts (id,title,content,role,role_context,status,category,author,date_created,updated_at,image_path,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,1)').run(id, post.title, post.content, post.role, post.role_context, post.status, post.category, req.user.name, now, now, image);
        audit(req.user, 'post.create', id);
      })();
    } catch (error) { if (image) fs.unlinkSync(path.join(uploadDir, image)); throw error; }
    res.status(201).json({ post: publicPost(findPost(id)) });
  }));
  const replacePost = db.transaction((id, post, version, user, action, image) => {
    const row = findPost(id);
    versionCheck(row, version);
    recordRevision(row, user);
    db.prepare('UPDATE posts SET title=?,content=?,role=?,role_context=?,status=?,category=?,updated_at=?,image_path=?,version=version+1 WHERE id=? AND version=?').run(post.title, post.content, post.role, post.role_context, post.status, post.category, new Date().toISOString(), image === undefined ? row.image_path : image, id, version);
    audit(user, action, id);
    return publicPost(findPost(id));
  });
  app.put('/api/posts/:id', editor, upload.single('file'), asyncRoute((req, res) => {
    const post = validatePost(req.body);
    const version = req.is('multipart/form-data') ? Number(req.body.version) : req.body.version;
    versionCheck(findPost(req.params.id), version);
    const image = req.file ? saveImage(req.file) : undefined;
    try { res.json({ post: replacePost(req.params.id, post, version, req.user, 'post.update', image) }); }
    catch (error) { if (image) fs.unlinkSync(path.join(uploadDir, image)); throw error; }
  }));
  app.patch('/api/posts/:id/status', editor, asyncRoute((req, res) => {
    if (!statuses.includes(req.body.status)) fail(400, 'Некорректный статус.');
    const row = findPost(req.params.id);
    res.json({ post: replacePost(row.id, { ...row, status: req.body.status }, req.body.version, req.user, `post.${req.body.status}`) });
  }));
  app.get('/api/posts/:id/revisions', editor, asyncRoute((req, res) => {
    findPost(req.params.id);
    const revisions = db.prepare('SELECT * FROM revisions WHERE post_id=? ORDER BY version DESC').all(req.params.id).map(row => ({ id: row.id, version: row.version, author: row.author, created_at: row.created_at, post: publicPost(JSON.parse(row.snapshot)) }));
    res.json({ revisions });
  }));
  app.post('/api/posts/:id/restore', editor, asyncRoute((req, res) => {
    const row = db.prepare('SELECT * FROM revisions WHERE id=? AND post_id=?').get(text(req.body.revisionId, 100, 'редакция'), req.params.id);
    if (!row) fail(404, 'Редакция не найдена.');
    const snapshot = JSON.parse(row.snapshot);
    const restored = validatePost(snapshot);
    res.json({ post: replacePost(req.params.id, restored, req.body.version, req.user, 'post.restore', snapshot.image_path) });
  }));
  app.delete('/api/posts/:id', editor, asyncRoute((req, res) => {
    db.transaction(() => {
      findPost(req.params.id);
      db.prepare('DELETE FROM posts WHERE id=?').run(req.params.id);
      audit(req.user, 'post.delete', req.params.id);
    })();
    // shortcut: orphaned images are retained to keep revision assets safe; add scheduled cleanup when storage grows.
    res.sendStatus(204);
  }));

  app.get('/uploads/:filename', asyncRoute((req, res) => {
    if (!/^[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/i.test(req.params.filename)) fail(404, 'Изображение не найдено.');
    const rows = db.prepare('SELECT * FROM posts WHERE image_path IS NOT NULL').all();
    if (!rows.some(row => path.posix.basename(row.image_path) === req.params.filename && visible(row, req.user))) fail(404, 'Изображение не найдено.');
    let filename = path.join(uploadDir, req.params.filename);
    if (!fs.existsSync(filename)) filename = path.join(__dirname, 'db', 'services', 'uploads', req.params.filename);
    if (!fs.existsSync(filename)) fail(404, 'Изображение не найдено.');
    res.sendFile(filename);
  }));

  app.get('/api/references', (req, res) => res.json(Object.fromEntries(referenceTypes.map(type => [type, db.prepare(`SELECT id,name FROM ${type} ORDER BY name`).all()]))));
  function referenceType(req) {
    if (!referenceTypes.includes(req.params.type)) fail(404, 'Справочник не найден.');
    return req.params.type;
  }
  app.post('/api/references/:type', admin, asyncRoute((req, res) => {
    const type = referenceType(req), name = text(req.body.name, 100, 'название'), id = randomUUID();
    db.transaction(() => {
      db.prepare(`INSERT INTO ${type} (id,name) VALUES (?,?)`).run(id, name);
      audit(req.user, `${type}.create`, id);
    })();
    res.status(201).json({ reference: { id, name } });
  }));
  app.put('/api/references/:type/:id', admin, asyncRoute((req, res) => {
    const type = referenceType(req), name = text(req.body.name, 100, 'название');
    db.transaction(() => {
      if (!db.prepare(`UPDATE ${type} SET name=? WHERE id=?`).run(name, req.params.id).changes) fail(404, 'Запись не найдена.');
      audit(req.user, `${type}.update`, req.params.id);
    })();
    res.json({ reference: { id: req.params.id, name } });
  }));
  app.delete('/api/references/:type/:id', admin, asyncRoute((req, res) => {
    const type = referenceType(req);
    db.transaction(() => {
      const reference = db.prepare(`SELECT * FROM ${type} WHERE id=?`).get(req.params.id);
      if (!reference) fail(404, 'Запись не найдена.');
      const relatedRoles = type === 'cities' ? ['city'] : type === 'groups' ? ['form', 'student'] : [];
      if (relatedRoles.length && db.prepare(`SELECT id FROM posts WHERE role IN (${relatedRoles.map(() => '?').join(',')}) AND EXISTS (SELECT 1 FROM json_each(posts.role_context) WHERE value IN (?,?))`).get(...relatedRoles, reference.id, reference.name)) fail(409, 'Справочник используется в материалах. Измените их аудиторию перед удалением.');
      if (type === 'roles' && db.prepare('SELECT id FROM users WHERE role IN (?,?)').get(reference.id, reference.name)) fail(409, 'Роль используется пользователями.');
      db.prepare(`DELETE FROM ${type} WHERE id=?`).run(req.params.id);
      audit(req.user, `${type}.delete`, req.params.id);
    })();
    res.sendStatus(204);
  }));

  function validateUser(body, existing) {
    const email = text(body.email, 254, 'email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Некорректный email.');
    const name = text(body.name, 100, 'имя');
    const role = body.role;
    if (!roles.includes(role)) fail(400, 'Некорректная роль.');
    const password = body.password || (existing ? null : '');
    if (password !== null && (typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password) > 72)) fail(400, 'Пароль: от 10 символов до 72 байт.');
    if (db.prepare('SELECT id FROM users WHERE lower(email)=? AND id!=?').get(email, existing?.id || '')) fail(409, 'Этот email уже используется.');
    return { email, name, role, password };
  }
  app.get('/api/users', admin, (req, res) => res.json({ users: db.prepare('SELECT * FROM users ORDER BY name').all().map(userView) }));
  app.post('/api/users', admin, asyncRoute(async (req, res) => {
    const user = validateUser(req.body), id = randomUUID();
    const password = await bcrypt.hash(user.password, options.bcryptCost || 12);
    db.transaction(() => {
      if (db.prepare('SELECT id FROM users WHERE lower(email)=?').get(user.email)) fail(409, 'Этот email уже используется.');
      db.prepare('INSERT INTO users (id,email,password,name,role) VALUES (?,?,?,?,?)').run(id, user.email, password, user.name, user.role);
      audit(req.user, 'user.create', id);
    })();
    res.status(201).json({ user: { id, email: user.email, name: user.name, role: user.role } });
  }));
  function protectLastAdmin(existing, role) {
    if (existing.role === 'admin' && role !== 'admin' && db.prepare("SELECT COUNT(*) total FROM users WHERE role='admin'").get().total <= 1) fail(409, 'Нельзя удалить или понизить последнего администратора.');
  }
  app.put('/api/users/:id', admin, asyncRoute(async (req, res) => {
    const existing = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
    if (!existing) fail(404, 'Пользователь не найден.');
    const user = validateUser(req.body, existing);
    const password = user.password ? await bcrypt.hash(user.password, options.bcryptCost || 12) : existing.password;
    db.transaction(() => {
      const current = db.prepare('SELECT * FROM users WHERE id=?').get(existing.id);
      if (!current) fail(404, 'Пользователь не найден.');
      protectLastAdmin(current, user.role);
      if (db.prepare('SELECT id FROM users WHERE lower(email)=? AND id!=?').get(user.email, existing.id)) fail(409, 'Этот email уже используется.');
      db.prepare('UPDATE users SET email=?,password=?,name=?,role=? WHERE id=?').run(user.email, password, user.name, user.role, existing.id);
      if (user.password || current.role !== user.role) db.prepare('UPDATE sessions SET revoked=1 WHERE user_id=?').run(existing.id);
      audit(req.user, 'user.update', existing.id);
    })();
    res.json({ user: { id: existing.id, email: user.email, name: user.name, role: user.role } });
  }));
  app.delete('/api/users/:id', admin, asyncRoute((req, res) => {
    db.transaction(() => {
      const existing = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
      if (!existing) fail(404, 'Пользователь не найден.');
      protectLastAdmin(existing, null);
      db.prepare('DELETE FROM users WHERE id=?').run(existing.id);
      audit(req.user, 'user.delete', existing.id);
    })();
    res.sendStatus(204);
  }));

  app.post('/api/visits', asyncRoute((req, res) => {
    let visitor = req.user?.id || req.cookies.bk_visitor;
    if (!visitor || !/^[a-zA-Z0-9_-]{8,100}$/.test(visitor)) visitor = randomUUID();
    if (!req.user) res.cookie('bk_visitor', visitor, { ...cookieOptions, maxAge: 365 * 24 * 60 * 60 * 1000 });
    const result = db.prepare('INSERT OR IGNORE INTO visits (visitor_id,date,role) VALUES (?,?,?)').run(visitor, new Date().toISOString().slice(0, 10), req.user?.role || 'guest');
    res.json({ recorded: result.changes > 0 });
  }));
  app.get('/api/stats', admin, (req, res) => {
    const counts = db.prepare("SELECT COUNT(*) posts,SUM(status='published') published,SUM(status='draft') drafts,SUM(status='review') review FROM posts").get();
    res.json({ ...counts, published: counts.published || 0, drafts: counts.drafts || 0, review: counts.review || 0,
      users: db.prepare('SELECT COUNT(*) n FROM users').get().n,
      visits: db.prepare('SELECT COUNT(*) n FROM visits').get().n + db.prepare('SELECT COUNT(*) n FROM visitors').get().n,
      visitsByDay: db.prepare('SELECT date,COUNT(*) visits FROM visits WHERE date>=date(\'now\',\'-13 days\') GROUP BY date ORDER BY date').all(),
      byRole: db.prepare('SELECT role,COUNT(*) users FROM users GROUP BY role').all(),
      recentAudit: db.prepare('SELECT * FROM audit ORDER BY created_at DESC LIMIT 20').all() });
  });
  app.get('/api/health', (req, res) => { db.prepare('SELECT 1').get(); res.json({ ok: true, database: 'ok' }); });
  app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist));
    app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }
  app.use((req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof multer.MulterError ? error.code === 'LIMIT_FILE_SIZE' ? 413 : 400 : error.status || (error.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'Внутренняя ошибка сервера.' : error instanceof multer.MulterError ? 'Некорректная загрузка или файл больше 5 МБ.' : error.message, ...(error.code === 'VERSION_CONFLICT' ? { code: error.code } : {}) });
  });
  return app;
}

module.exports = { createApp };
