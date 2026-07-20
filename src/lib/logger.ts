import pino, { type LoggerOptions } from 'pino';

import { env } from '../config/env.js';

const loggerOptions: LoggerOptions = {
  level: env.LOG_LEVEL,

  base: {
    service: 'planora-api',
    environment: env.NODE_ENV,
  },

  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers.set-cookie',
      'password',
      'passwordHash',
      'accessToken',
      'refreshToken',
      'storePassword',
    ],
    censor: '[REDACTED]',
  },
};

const developmentTransport =
  env.NODE_ENV === 'development'
    ? pino.transport({
        target: 'pino-pretty',

        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
          singleLine: false,
        },
      })
    : null;

export const logger = developmentTransport
  ? pino(loggerOptions, developmentTransport)
  : pino(loggerOptions);
