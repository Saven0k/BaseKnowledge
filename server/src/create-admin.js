const bcrypt = require('bcrypt');
const { randomUUID } = require('node:crypto');
const { createDatabase } = require('./db/db');

function createFirstAdmin(db, { email, name, password }) {
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Укажите корректный ADMIN_EMAIL.');
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) throw new Error('Укажите ADMIN_NAME (1–100 символов).');
  if (typeof password !== 'string' || password.length < 10 || Buffer.byteLength(password) > 72) throw new Error('ADMIN_PASSWORD должен содержать минимум 10 символов и не более 72 байт.');
  return db.transaction(() => {
    if (db.prepare("SELECT id FROM users WHERE role='admin'").get()) throw new Error('Администратор уже существует. Используйте панель управления.');
    const normalizedEmail = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE lower(email)=?').get(normalizedEmail)) throw new Error('Этот email уже используется.');
    const user = { id: randomUUID(), email: normalizedEmail, name: name.trim(), role: 'admin' };
    db.prepare('INSERT INTO users (id,email,password,name,role) VALUES (?,?,?,?,?)').run(user.id, user.email, bcrypt.hashSync(password, 12), user.name, user.role);
    return user;
  })();
}

if (require.main === module) {
  const db = createDatabase();
  try {
    createFirstAdmin(db, { email: process.env.ADMIN_EMAIL, name: process.env.ADMIN_NAME, password: process.env.ADMIN_PASSWORD });
    console.info('Первый администратор создан. Демо-данные не добавлены.');
  } finally { db.close(); }
}

module.exports = { createFirstAdmin };
