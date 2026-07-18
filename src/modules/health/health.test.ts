import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../../app.js';

describe('GET /api/v1/health/live', () => {
  it('returns the API liveness status', async () => {
    const response = await request(app).get('/api/v1/health/live').expect(200);

    expect(response.body).toMatchObject({
      success: true,
      message: 'Planora API is alive',
      data: {
        status: 'up',
      },
    });

    expect(response.body.data.timestamp).toBeTypeOf('string');
    expect(response.headers['x-request-id']).toBeTypeOf('string');
  });
});
