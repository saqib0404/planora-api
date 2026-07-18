import type { RequestHandler } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';

export const getLiveness: RequestHandler = (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Planora API is alive',
    data: {
      status: 'up',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
};

export const getReadiness: RequestHandler = async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      message: 'Planora API is ready',
      data: {
        status: 'ready',
        database: 'up',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    req.log.error({ err: error }, 'Database readiness check failed');

    next(new AppError(503, 'The database is currently unavailable', 'DATABASE_UNAVAILABLE'));
  }
};
