import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info(
    {
      port: env.PORT,
      environment: env.NODE_ENV,
    },
    'Planora API started',
  );
});

let isShuttingDown = false;

const shutdown = (reason: string, exitCode = 0): void => {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  logger.info({ reason }, 'Graceful shutdown started');

  const forceShutdownTimer = setTimeout(() => {
    logger.fatal('Graceful shutdown timed out');
    process.exit(1);
  }, 10_000);

  forceShutdownTimer.unref();

  server.close(() => {
    void prisma
      .$disconnect()
      .then(() => {
        clearTimeout(forceShutdownTimer);
        logger.info('Database connection closed');
        process.exit(exitCode);
      })
      .catch((error: unknown) => {
        logger.error({ err: error }, 'Database disconnection failed');
        process.exit(1);
      });
  });
};

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  shutdown('uncaughtException', 1);
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ reason }, 'Unhandled promise rejection');
  shutdown('unhandledRejection', 1);
});
