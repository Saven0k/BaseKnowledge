# BaseKnowledge API

Express API с SQLite, ролевым доступом, JWT-сессиями в HttpOnly cookie и историей редакций.

Инструкция запуска, демонстрационные аккаунты и развёртывание: [основной README](../README.md).
Контракты API: [docs/API.md](../docs/API.md).

```sh
npm ci
npm run seed
npm run dev
npm test
```

Скрипты запуска и seed загружают `.env`, если он существует. Пути `DB_PATH` и `UPLOAD_DIR` относительно рабочей директории; стандартные пути вычисляются относительно исходников сервера.
