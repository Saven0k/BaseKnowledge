const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const defaultPath = path.join(__dirname, 'dataBase', 'baseLore.db');
const roles = ['student', 'teacher', 'editor', 'admin'];

function createDatabase(filename = process.env.DB_PATH || defaultPath) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  const db = new Database(filename);
  db.function('casefold', { deterministic: true }, value => String(value ?? '').toLocaleLowerCase('ru'));
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (exists && !db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'name') && filename !== ':memory:') {
    const backup = `${filename}.before-upgrade-${Date.now()}.db`;
    db.prepare('VACUUM INTO ?').run(backup);
    console.info(`Резервная копия исходной базы: ${backup}`);
  }
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, email TEXT NOT NULL, password TEXT NOT NULL,
        countVisit INTEGER NOT NULL DEFAULT 0, role TEXT NOT NULL DEFAULT 'student'
      );
      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'all', role_context TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'draft', date_created TEXT NOT NULL, image_path TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        refresh_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS revisions (
        id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        snapshot TEXT NOT NULL, version INTEGER NOT NULL, author TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
        entity_id TEXT NOT NULL, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS visits (
        visitor_id TEXT NOT NULL, date TEXT NOT NULL, role TEXT NOT NULL,
        PRIMARY KEY (visitor_id, date)
      );
      CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, date_visit TEXT);
      CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS revisions_post ON revisions(post_id, version);
    `);
    for (const table of ['cities', 'groups', 'specialities', 'roles']) {
      db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, name TEXT NOT NULL)`);
    }
    const addColumns = (table, fields) => {
      const columns = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name));
      for (const [name, definition] of Object.entries(fields)) {
        if (!columns.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
      }
    };
    addColumns('users', { name: "TEXT NOT NULL DEFAULT ''", legacy_role: 'TEXT' });
    addColumns('posts', {
      category: "TEXT NOT NULL DEFAULT 'study'", author: "TEXT NOT NULL DEFAULT 'Редакция'",
      updated_at: "TEXT NOT NULL DEFAULT ''", version: 'INTEGER NOT NULL DEFAULT 1', legacy_role: 'TEXT',
    });
    const roleMap = { student: 'student', teacher: 'teacher', editor: 'editor', admin: 'admin', студент: 'student', преподаватель: 'teacher', редактор: 'editor', администратор: 'admin' };
    const updateUser = db.prepare('UPDATE users SET password=?,name=?,role=?,legacy_role=? WHERE id=?');
    for (const user of db.prepare('SELECT * FROM users').all()) {
      const role = roleMap[String(user.role || '').toLowerCase()] || 'student';
      const password = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(user.password || '')
        ? user.password : bcrypt.hashSync(user.password || randomUUID(), 12);
      updateUser.run(password, user.name || String(user.email || 'Пользователь').split('@')[0], role,
        roles.includes(user.role) ? user.legacy_role || null : user.role, user.id);
    }
    const updatePost = db.prepare('UPDATE posts SET role=?,legacy_role=?,status=?,role_context=?,updated_at=?,image_path=? WHERE id=?');
    for (const post of db.prepare('SELECT * FROM posts').all()) {
      const validRole = ['all', 'student', 'teacher', 'city', 'form'].includes(post.role);
      let contexts = [];
      try { contexts = JSON.parse(post.role_context); } catch { contexts = String(post.role_context || '').split(','); }
      if (!Array.isArray(contexts)) contexts = [];
      contexts = contexts.filter(value => typeof value === 'string' && value !== 'null');
      const contextTable = post.role === 'city' ? 'cities' : ['form', 'student'].includes(post.role) ? 'groups' : null;
      if (contextTable) contexts = contexts.map(value => db.prepare(`SELECT id FROM ${contextTable} WHERE id=? OR name=? ORDER BY id LIMIT 1`).get(value, value)?.id || value);
      const status = ['draft', 'review', 'published'].includes(post.status) ? post.status
        : ['1', 'true', 'published'].includes(String(post.status)) ? 'published' : 'draft';
      updatePost.run(validRole ? post.role : 'all', validRole ? post.legacy_role || null : post.role,
        validRole ? status : 'draft', JSON.stringify([...new Set(contexts)]),
        post.updated_at || new Date().toISOString(), post.image_path && post.image_path !== 'null' ? post.image_path.replaceAll('\\', '/') : null, post.id);
    }
    db.exec('CREATE INDEX IF NOT EXISTS posts_visibility ON posts(status,role,updated_at)');
    db.pragma('user_version = 2');
  })();
  return db;
}

module.exports = { createDatabase, roles, defaultPath };
