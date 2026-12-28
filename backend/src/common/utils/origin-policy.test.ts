import { describe, it, expect } from 'bun:test';
import express from 'express';
import cors from 'cors';
import request from 'supertest';
import {
  corsOptions,
  isHostAllowed,
  isOriginAllowed,
  parseAllowedHosts,
  parseCorsOrigins,
  refuseForeignChanges,
  refuseUnknownHosts,
} from './origin-policy';

describe('isHostAllowed', () => {
  const none = parseAllowedHosts(undefined);
  it.each([
    '192.168.1.5',
    '192.168.1.5:8080',
    '[fd00::5]:80',
    'localhost:3000',
    'inker',
    'inker:80',
    'inker.local',
    'inker.lan',
    'inker.home.arpa',
    'nas.internal',
  ])('lets in the home-network name %s', (host) => expect(isHostAllowed(host, none)).toBe(true));

  it.each(['evil.example', 'rebind.attacker.com:80', 'inker.local.evil.com'])('refuses %s', (host) =>
    expect(isHostAllowed(host, none)).toBe(false));

  it('lets in names from ALLOWED_HOSTS and API_URL', () => {
    const allowed = parseAllowedHosts('inker.example.com, .home.example.org', 'https://trmnl.example.net:8443');
    expect(isHostAllowed('inker.example.com', allowed)).toBe(true);
    expect(isHostAllowed('a.home.example.org', allowed)).toBe(true);
    expect(isHostAllowed('home.example.org', allowed)).toBe(true);
    expect(isHostAllowed('trmnl.example.net:8443', allowed)).toBe(true);
    expect(isHostAllowed('example.com', allowed)).toBe(false);
  });

  it('lets in everything with ALLOWED_HOSTS=*', () => expect(isHostAllowed('evil.example', parseAllowedHosts('*'))).toBe(true));
});

describe('refuseUnknownHosts in an app', () => {
  const app = express();
  app.use(refuseUnknownHosts(parseAllowedHosts(undefined)));
  app.all('*', (_req, res) => res.send('ok'));

  it('refuses the API under a foreign name (DNS rebinding)', async () => {
    const r = await request(app).post('/api/auth/login').set('Host', 'rebind.attacker.com');
    expect(r.status).toBe(403);
    expect(r.body.message).toContain('ALLOWED_HOSTS');
  });
  it('refuses a forged X-Forwarded-Host as well', async () => {
    const r = await request(app).get('/api/devices').set('Host', 'inker.local').set('X-Forwarded-Host', 'evil.example');
    expect(r.status).toBe(403);
  });
  it.each([
    '/api/display',
    '/api/setup/',
    '/api/log',
    '/api/device-images/design/3',
    '/api/plugins/instances/4/render',
    '/uploads/screens/a.png',
    '/health',
  ])('keeps device path %s working under any name', async (path) => {
    expect((await request(app).get(path).set('Host', 'trmnl.example.com')).status).toBe(200);
  });
  it('lets the home-network name through', async () => {
    expect((await request(app).post('/api/auth/login').set('Host', '192.168.1.5')).status).toBe(200);
  });
});

const req = (headers: Record<string, string | undefined>, method = 'GET') =>
  ({ method, headers }) as any;

describe('parseCorsOrigins', () => {
  it('reads nothing as "own pages only"', () => {
    expect(parseCorsOrigins(undefined)).toEqual([]);
    expect(parseCorsOrigins('')).toEqual([]);
  });
  it('reads * as every site', () => expect(parseCorsOrigins(' * ')).toBe('*'));
  it('reads a list', () =>
    expect(parseCorsOrigins('https://A.example/, http://b.example:8080')).toEqual([
      'https://a.example',
      'http://b.example:8080',
    ]));
});

describe('isOriginAllowed', () => {
  it('lets requests without Origin through (devices, scripts)', () =>
    expect(isOriginAllowed(req({ host: 'inker.local' }), [])).toBe(true));
  it('lets Inker\'s own pages through', () => {
    expect(isOriginAllowed(req({ host: '192.168.1.5', origin: 'http://192.168.1.5' }), [])).toBe(true);
    expect(isOriginAllowed(req({ host: 'inker.local:8080', origin: 'http://inker.local:8080' }), [])).toBe(true);
    expect(isOriginAllowed(req({ host: 'inker.local:80', origin: 'http://inker.local' }), [])).toBe(true);
  });
  it('lets the own pages through a reverse proxy that rewrites Host', () =>
    expect(
      isOriginAllowed(req({ host: 'inker:80', 'x-forwarded-host': 'inker.example.com', origin: 'https://inker.example.com' }), []),
    ).toBe(true));
  it('refuses other sites', () => {
    expect(isOriginAllowed(req({ host: '192.168.1.5', origin: 'http://evil.example' }), [])).toBe(false);
    expect(isOriginAllowed(req({ host: '192.168.1.5', origin: 'http://192.168.1.5:8080' }), [])).toBe(false);
    expect(isOriginAllowed(req({ host: '192.168.1.5', origin: 'null' }), [])).toBe(false);
  });
  it('lets named sites and * through', () => {
    expect(isOriginAllowed(req({ host: 'x', origin: 'https://ha.example' }), ['https://ha.example'])).toBe(true);
    expect(isOriginAllowed(req({ host: 'x', origin: 'http://evil.example' }), '*')).toBe(true);
  });
});

describe('origin policy in an app', () => {
  const app = express();
  const allowed = parseCorsOrigins(undefined);
  app.use(refuseForeignChanges(allowed));
  app.use(cors(corsOptions(allowed) as any));
  app.get('/data', (_req, res) => res.json({ secret: 1 }));
  app.post('/login', (_req, res) => res.json({ token: 't' }));

  it('gives other sites no CORS header, so they cannot read replies', async () => {
    const r = await request(app).get('/data').set('Host', 'inker.local').set('Origin', 'http://evil.example');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('refuses a change sent by another site', async () => {
    const r = await request(app).post('/login').set('Host', 'inker.local').set('Origin', 'http://evil.example');
    expect(r.status).toBe(403);
  });
  it('fails the preflight of another site', async () => {
    const r = await request(app)
      .options('/login')
      .set('Host', 'inker.local')
      .set('Origin', 'http://evil.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,authorization');
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('lets the own pages and devices sign in', async () => {
    const own = await request(app).post('/login').set('Host', 'inker.local').set('Origin', 'http://inker.local');
    const device = await request(app).post('/login').set('Host', 'inker.local');
    expect(own.status).toBe(200);
    expect(device.status).toBe(200);
  });
});
