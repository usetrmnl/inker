import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { Controller, Get, INestApplication, Param, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ImageAccessGuard } from './image-access.guard';
import { PinAuthService } from '../pin-auth.service';
import { signUrl, verifySignedPath } from '../../common/utils/signed-url';

@Controller('api/plugins/instances')
class RenderController {
  @Get(':id/render')
  @UseGuards(ImageAccessGuard)
  render(@Param('id') id: string) {
    return `image ${id}`;
  }
}

describe('ImageAccessGuard (e2e)', () => {
  let app: INestApplication;
  const get = (path: string) => request(app.getHttpServer()).get(path);

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      controllers: [RenderController],
      providers: [{ provide: PinAuthService, useValue: { validateSession: (t: string) => t === 'good-session' } }],
    }).compile();
    app = fixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('refuses a plain request', async () => {
    expect((await get('/api/plugins/instances/5/render?mode=device')).status).toBe(401);
  });

  it('opens a signed URL, as handed to devices', async () => {
    const url = signUrl('http://192.168.1.5/api/plugins/instances/5/render?mode=device&t=1');
    const response = await get(url.replace('http://192.168.1.5', ''));
    expect(response.status).toBe(200);
    expect(response.text).toBe('image 5');
  });

  it('refuses a signature made for another image', async () => {
    const url = signUrl('/api/plugins/instances/5/render');
    const sig = new URL(url, 'http://x').search;
    expect((await get(`/api/plugins/instances/6/render${sig}`)).status).toBe(401);
  });

  it('refuses an expired or altered signature', async () => {
    const old = signUrl('/api/plugins/instances/5/render', 60, Date.now() - 120_000);
    expect((await get(old)).status).toBe(401);
    const later = new URL(signUrl('/api/plugins/instances/5/render'), 'http://x');
    later.searchParams.set('exp', String(Number(later.searchParams.get('exp')) + 3600));
    expect((await get(later.pathname + later.search)).status).toBe(401);
  });

  it('opens with the session in ?token= or an Authorization header', async () => {
    expect((await get('/api/plugins/instances/5/render?token=good-session')).status).toBe(200);
    expect((await get('/api/plugins/instances/5/render').set('Authorization', 'Bearer good-session')).status).toBe(200);
    expect((await get('/api/plugins/instances/5/render?token=bad')).status).toBe(401);
  });

  it('keeps the signature valid behind a reverse proxy sub-path', () => {
    const url = new URL(signUrl('https://example.com/inker/api/plugins/instances/5/render'));
    expect(verifySignedPath('/api/plugins/instances/5/render', url.searchParams.get('exp'), url.searchParams.get('sig'))).toBe(true);
  });
});
