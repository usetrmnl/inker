import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { PluginsController } from './plugins.controller';
import { PluginsService } from './plugins.service';
import { OAuthService } from './oauth/oauth.service';
import { SessionService } from '../auth/session.service';

describe('PluginsController (e2e)', () => {
  let app: INestApplication;
  let internalServer: ReturnType<typeof Bun.serve>;
  const folder = mkdtempSync(join(tmpdir(), 'trmnl-'));

  beforeAll(async () => {
    writeFileSync(join(folder, 'private.txt'), 'private');
    internalServer = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('private') });

    const fixture = await Test.createTestingModule({
      controllers: [PluginsController],
      providers: [
        { provide: PluginsService, useValue: {} },
        { provide: OAuthService, useValue: {} },
        { provide: SessionService, useValue: { validateSession: () => false } },
      ],
    }).compile();
    app = fixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    internalServer?.stop(true);
    rmSync(folder, { recursive: true, force: true });
  });

  describe('GET /plugins/recipe-image', () => {
    it.each([
      ['a local file', () => `file://${folder}/private.txt`],
      ['another server on the network', () => `http://127.0.0.1:${internalServer.port}/?trmnl`],
    ])('should not return %s', async (_target, url) => {
      const response = await request(app.getHttpServer()).get('/plugins/recipe-image').query({ url: url() });

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect((response.body?.toString() ?? '') + (response.text ?? '')).not.toContain('private');
    });
  });

  describe('POST /plugins/webhooks/:slug', () => {
    it('should not accept plugin data from outside', async () => {
      const response = await request(app.getHttpServer())
        .post('/plugins/webhooks/grafana_panel')
        .send({ image_base64: 'data:,' });

      expect(response.status).toBe(404);
    });
  });
});
