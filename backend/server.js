require('dotenv').config();

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const { devBypassEnabled } = require('./middleware/bi-auth');
const { productionConfigErrors, licenceKeyPairError } = require('./security/startupChecks');

const PORT = process.env.PORT || 3001;

// ── Startup guard ──────────────────────────────────────────────────────────
// In production, refuse an insecure configuration instead of serving client data
// (security/startupChecks.js lists every check).
const guardErrors = productionConfigErrors();
if (guardErrors.length) {
  console.error('❌ Refusing to start: insecure production configuration.');
  for (const e of guardErrors) console.error(`   - ${e}`);
  process.exit(1);
}
// Every environment: a licence key pair that does not match makes every POS activation fail.
const keyPairError = licenceKeyPairError();
if (keyPairError) {
  console.error(`❌ Refusing to start: ${keyPairError}`);
  process.exit(1);
}
if (devBypassEnabled()) {
  console.warn('⚠️  BI_DEV_AUTH_BYPASS=true: token-less BI requests are treated as a DEV ADMIN. Never use this outside local development.');
}

const app = require('./app');

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  // Don't exit process on Render - let it recover
  if (process.env.NODE_ENV === 'production') {
    console.log('🔄 Continuing despite uncaught exception...');
  }
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  // Don't exit process on Render - let it recover
  if (process.env.NODE_ENV === 'production') {
    console.log('🔄 Continuing despite unhandled rejection...');
  }
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
});

const autoSeed = require('./utils/autoSeed');
const { bootstrapAdmin } = require('./utils/bootstrapAdmin');

// Seed, then make sure an administrator can sign in, then listen: no request is served
// before the first administrator exists. Migrations run in the Dockerfile CMD.
(async () => {
  await autoSeed();
  try {
    const { errors, notes } = await bootstrapAdmin();
    for (const n of notes) console.log(`🔐 Bootstrap: ${n}`);
    if (errors.length) {
      console.error('❌ Refusing to start: no administrator can sign in.');
      for (const e of errors) console.error(`   - ${e}`);
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Refusing to start: the administrator bootstrap failed:', error);
    process.exit(1);
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
    console.log(`📊 Environment: ${process.env.NODE_ENV}`);
  });

  // Background ETL jobs (services/etlQueue.js). ETL_WORKER_DISABLED=true runs none here.
  if (process.env.ETL_WORKER_DISABLED !== 'true') require('./services/etlQueue').startWorker();

  // Purge of deleted clients whose retention is over (services/clientDeletion.js): at boot,
  // then every CLIENT_PURGE_INTERVAL_MINUTES (default 60). CLIENT_PURGE_DISABLED=true stops it.
  if (process.env.CLIENT_PURGE_DISABLED !== 'true') {
    const { purgeDueClients } = require('./services/clientDeletion');
    const runPurge = async () => {
      try {
        const reports = await purgeDueClients();
        for (const r of reports) console.log(`🧹 Client purge ${r.clientId}: ${r.error ? `FAILED (${r.error}), retried later` : 'done'}`);
      } catch (error) {
        console.error('Client purge run failed:', error.message);
      }
    };
    const minutes = Math.max(1, Number(process.env.CLIENT_PURGE_INTERVAL_MINUTES) || 60);
    setTimeout(runPurge, 5000).unref();
    setInterval(runPurge, minutes * 60 * 1000).unref();
  }
})();
