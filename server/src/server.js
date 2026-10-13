const { createApp } = require('./app');

const app = createApp();
const port = Number(process.env.PORT || 5000);
const server = app.listen(port, () => console.info(`BaseKnowledge: http://localhost:${port}`));

function shutdown() {
  server.close(() => { app.locals.db.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
