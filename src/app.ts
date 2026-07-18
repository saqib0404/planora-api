import { randomUUID } from 'node:crypto';

import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';

import { AppError } from './common/errors/app-error.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { apiRouter } from './routes/index.js';
import { pinoHttp } from 'pino-http';

export const app = express();

const allowedOrigins = new Set(env.CLIENT_ORIGINS);

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
    pinoHttp({
        logger,

        genReqId(request, response) {
            const incomingRequestId = request.headers['x-request-id'];

            if (typeof incomingRequestId === 'string') {
                response.setHeader('x-request-id', incomingRequestId);
                return incomingRequestId;
            }

            const requestId = randomUUID();
            response.setHeader('x-request-id', requestId);

            return requestId;
        },
    }),
);

app.use(
    helmet({
        crossOriginResourcePolicy: {
            policy: 'cross-origin',
        },
    }),
);

app.use(
    cors({
        credentials: true,

        origin(origin, callback) {
            if (!origin || allowedOrigins.has(origin)) {
                callback(null, true);
                return;
            }

            callback(
                new AppError(
                    403,
                    'This origin is not permitted to access the API',
                    'CORS_ORIGIN_DENIED',
                ),
            );
        },

        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

        allowedHeaders: [
            'Content-Type',
            'Authorization',
            'X-Request-Id',
            'X-CSRF-Token',
            'Idempotency-Key',
        ],
        exposedHeaders: [
            'X-Request-Id',
        ],
    }),
);

app.use(compression());

app.use(
    '/api',
    rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 300,
        standardHeaders: true,
        legacyHeaders: false,

        handler(req, res) {
            res.status(429).json({
                success: false,
                error: {
                    code: 'RATE_LIMIT_EXCEEDED',
                    message: 'Too many requests. Please try again later.',
                },
                requestId: req.id,
            });
        },
    }),
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

app.use('/api/v1', apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);