import { describe, it, expect, beforeEach } from 'bun:test';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { AccountService } from './account.service';

/** Just enough of Prisma's user table, in memory. */
function fakePrisma() {
  const users: { id: number; username: string; passwordHash: string }[] = [];
  return {
    users,
    user: {
      count: async () => users.length,
      create: async ({ data }: any) => {
        if (users.some((u) => u.username === data.username)) throw new Error('unique');
        const user = { id: users.length + 1, ...data };
        users.push(user);
        return user;
      },
      findUnique: async ({ where }: any) =>
        users.find((u) => (where.id !== undefined ? u.id === where.id : u.username === where.username)) ?? null,
      update: async ({ where, data }: any) => Object.assign(users.find((u) => u.id === where.id)!, data),
    },
  };
}

const config = (pin?: string) => ({ get: (key: string) => (key === 'admin.pin' ? pin : undefined) });

describe('AccountService', () => {
  let prisma: ReturnType<typeof fakePrisma>;
  let service: AccountService;

  beforeEach(() => {
    prisma = fakePrisma();
    service = new AccountService(prisma as any, config() as any);
  });

  it('makes a setup code like ABCD-EFGH-JKMN, without look-alike characters', () => {
    expect(service.getSetupCode()).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  });

  it('creates the account with the setup code, in any case and without dashes', async () => {
    const code = service.getSetupCode().toLowerCase().replace(/-/g, ' ');
    const user = await service.createAccount(code, ' admin ', 'long password');
    expect(user.username).toBe('admin');
    expect(prisma.users[0].passwordHash).toStartWith('$argon2id$');
    expect(prisma.users[0].passwordHash).not.toContain('long password');
  });

  it('refuses a wrong setup code', async () => {
    await expect(service.createAccount('WRONG-CODE-0000', 'admin', 'long password')).rejects.toThrow(UnauthorizedException);
    expect(prisma.users).toHaveLength(0);
  });

  it('refuses a second account', async () => {
    await service.createAccount(service.getSetupCode(), 'admin', 'long password');
    await expect(service.createAccount(service.getSetupCode(), 'other', 'long password')).rejects.toThrow(ConflictException);
  });

  it('creates only one account when two requests come at once', async () => {
    const code = service.getSetupCode();
    const results = await Promise.allSettled([
      service.createAccount(code, 'first', 'long password'),
      service.createAccount(code, 'second', 'long password'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(prisma.users).toHaveLength(1);
  });

  it('accepts the ADMIN_PIN of an upgraded install', async () => {
    service = new AccountService(prisma as any, config('739182') as any);
    expect(service.pinAccepted()).toBe(true);
    expect((await service.createAccount('739182', 'admin', 'long password')).username).toBe('admin');
  });

  it('does not accept the public default PIN 1111', async () => {
    service = new AccountService(prisma as any, config('1111') as any);
    expect(service.pinAccepted()).toBe(false);
    await expect(service.createAccount('1111', 'admin', 'long password')).rejects.toThrow(UnauthorizedException);
  });

  it('signs in with the right password only', async () => {
    await service.createAccount(service.getSetupCode(), 'admin', 'long password');
    expect((await service.verifyLogin('admin', 'long password'))?.username).toBe('admin');
    expect(await service.verifyLogin('admin', 'wrong password')).toBeUndefined();
    expect(await service.verifyLogin('nobody', 'long password')).toBeUndefined();
  });

  it('changes the password after checking the current one', async () => {
    const user = await service.createAccount(service.getSetupCode(), 'admin', 'long password');
    await expect(service.changePassword(user.id, 'wrong', 'new long password')).rejects.toThrow(BadRequestException);
    await service.changePassword(user.id, 'long password', 'new long password');
    expect(await service.verifyLogin('admin', 'long password')).toBeUndefined();
    expect((await service.verifyLogin('admin', 'new long password'))?.username).toBe('admin');
  });

  it('prints the setup code as a block of its own, until the account exists', async () => {
    let out = '';
    await service.printSetupBanner((t) => (out += t));
    const plain = out.replace(/\x1b\[[0-9;]*m/g, '');
    expect(plain).toContain('INKER HAS NO ACCOUNT YET');
    expect(plain).toContain(`setup code: ${service.getSetupCode()}`);
    expect(plain.split('\n').filter((l) => /^=+$/.test(l))).toHaveLength(2);

    await service.createAccount(service.getSetupCode(), 'admin', 'long password');
    out = '';
    await service.printSetupBanner((t) => (out += t));
    expect(out).toBe('');
  });
});
