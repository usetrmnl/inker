import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { SessionService } from './session.service';
import { AccountService } from './account.service';

describe('AuthController (e2e)', () => {
  let app: INestApplication;
  let hasAccount = true;
  const http = () => request(app.getHttpServer());

  const mockAccountService = {
    hasAccount: async () => hasAccount,
    pinAccepted: () => false,
    createAccount: async (code: string, username: string) => {
      if (code !== 'GOOD-CODE') throw new (require('@nestjs/common').UnauthorizedException)('Wrong setup code');
      return { id: 1, username };
    },
    verifyLogin: async (username: string, password: string) =>
      username === 'admin' && password === 'right password' ? { id: 1, username } : undefined,
    getUsername: async () => 'admin',
    changePassword: async () => {},
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [SessionService, { provide: AccountService, useValue: mockAccountService }],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('GET /auth/status', () => {
    it('says whether the account still has to be created', async () => {
      hasAccount = false;
      expect((await http().get('/auth/status')).body.setupRequired).toBe(true);
      hasAccount = true;
      expect((await http().get('/auth/status')).body.setupRequired).toBe(false);
    });
  });

  describe('POST /auth/setup', () => {
    it('creates the account and signs in', async () => {
      hasAccount = false;
      const response = await http().post('/auth/setup').send({ code: 'GOOD-CODE', username: 'admin', password: 'long password' }).expect(200);
      expect(response.body.token).toHaveLength(64);
      await http().post('/auth/validate').set('Authorization', `Bearer ${response.body.token}`).expect(200);
      hasAccount = true;
    });

    it('refuses a wrong code', async () => {
      await http().post('/auth/setup').send({ code: 'BAD', username: 'admin', password: 'long password' }).expect(401);
    });

    it('refuses a short password and an odd username', async () => {
      await http().post('/auth/setup').send({ code: 'GOOD-CODE', username: 'admin', password: 'short' }).expect(400);
      await http().post('/auth/setup').send({ code: 'GOOD-CODE', username: 'ad min<', password: 'long password' }).expect(400);
    });
  });

  describe('POST /auth/login', () => {
    it('returns a token for the right password', async () => {
      const response = await http().post('/auth/login').send({ username: 'admin', password: 'right password' }).expect(200);
      expect(response.body.token).toHaveLength(64);
      expect(response.body.username).toBe('admin');
    });

    it('returns 401 for a wrong password', async () => {
      await http().post('/auth/login').send({ username: 'admin', password: 'nope' }).expect(401);
    });

    it('returns 400 for the old PIN body', async () => {
      await http().post('/auth/login').send({ pin: '1234' }).expect(400);
    });

    it('returns 409 while there is no account', async () => {
      hasAccount = false;
      await http().post('/auth/login').send({ username: 'admin', password: 'right password' }).expect(409);
      hasAccount = true;
    });
  });

  describe('POST /auth/logout', () => {
    it('should return success', async () => {
      const response = await http().post('/auth/logout').set('Authorization', 'Bearer test-token').expect(200);
      expect(response.body.message).toBe('Logout successful');
    });
  });

  describe('POST /auth/validate', () => {
    it('returns 401 for missing header, bad format and unknown session', async () => {
      await http().post('/auth/validate').expect(401);
      await http().post('/auth/validate').set('Authorization', 'InvalidFormat').expect(401);
      await http().post('/auth/validate').set('Authorization', 'Bearer expired-token').expect(401);
    });
  });
});
