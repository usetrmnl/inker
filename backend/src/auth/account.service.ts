import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

/** Letters and digits that cannot be mistaken for each other (no 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Verifying against this keeps a login for an unknown name as slow as for a known one. */
const DUMMY_HASH_INPUT = 'inker-no-such-account';

/**
 * The account that signs in to Inker.
 *
 * At first start there is none. Whoever creates it must show they own this
 * Inker: with the one-time setup code Inker prints in its log, or, on an
 * install upgraded from the PIN days, with the ADMIN_PIN it was started with
 * (unless that is still the well-known 1111).
 */
@Injectable()
export class AccountService implements OnModuleInit {
  private readonly logger = new Logger(AccountService.name);
  private setupCode: string | null = null;
  private dummyHash: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    try {
      if (!(await this.hasAccount())) this.announceSetupCode();
    } catch {
      // The database may not be ready in some tests; the code is made when first asked for.
    }
  }

  async hasAccount(): Promise<boolean> {
    return (await this.prisma.user.count()) > 0;
  }

  /** True when the PIN of an upgraded install may be used to create the account. */
  pinAccepted(): boolean {
    const pin = this.legacyPin();
    return pin !== undefined;
  }

  /** Creates the one account, if none exists yet and the claim is right. */
  async createAccount(claim: string, username: string, password: string): Promise<{ id: number; username: string }> {
    // One at a time, so two requests at once cannot both create an account.
    const previous = this.creating;
    let release!: () => void;
    this.creating = new Promise<void>((resolve) => (release = resolve));
    await previous;
    try {
      return await this.createAccountNow(claim, username, password);
    } finally {
      release();
    }
  }

  private creating: Promise<void> = Promise.resolve();

  private async createAccountNow(claim: string, username: string, password: string) {
    if (await this.hasAccount()) throw new ConflictException('The account already exists. Sign in instead.');
    if (!this.claimIsValid(claim)) {
      throw new UnauthorizedException(
        this.pinAccepted() ? 'Wrong setup code or PIN' : 'Wrong setup code. It is in the container log (docker logs inker).',
      );
    }
    const passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id' });
    const user = await this.prisma.user.create({ data: { username: username.trim(), passwordHash } });
    this.setupCode = null;
    this.logger.log(`Account "${user.username}" created. The setup code is no longer valid.`);
    return { id: user.id, username: user.username };
  }

  /** The account for this name and password, or undefined. */
  async verifyLogin(username: string, password: string): Promise<{ id: number; username: string } | undefined> {
    const user = await this.prisma.user.findUnique({ where: { username: username.trim() } });
    if (!user) {
      await Bun.password.verify(password, await this.getDummyHash());
      return undefined;
    }
    const ok = await Bun.password.verify(password, user.passwordHash);
    return ok ? { id: user.id, username: user.username } : undefined;
  }

  async getUsername(userId: number): Promise<string | undefined> {
    return (await this.prisma.user.findUnique({ where: { id: userId } }))?.username;
  }

  async changePassword(userId: number, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await Bun.password.verify(currentPassword, user.passwordHash))) {
      // 400, not 401: the web app signs out on any 401.
      throw new BadRequestException('The current password is wrong');
    }
    const passwordHash = await Bun.password.hash(newPassword, { algorithm: 'argon2id' });
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  }

  /** The current setup code, made and logged when first needed. */
  getSetupCode(): string {
    if (!this.setupCode) this.announceSetupCode();
    return this.setupCode!;
  }

  private announceSetupCode() {
    this.setupCode = Array.from({ length: 12 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)])
      .join('')
      .replace(/(.{4})(?=.)/g, '$1-');
    this.logger.warn(`No account yet. Create it in the browser with the setup code: ${this.setupCode}`);
  }

  /**
   * Prints the setup code as a block of its own, without the log prefix,
   * so it stands out. main.ts calls it once Inker is listening, which makes
   * it the last thing in the start-up log.
   */
  async printSetupBanner(write: (text: string) => void = (t) => process.stdout.write(t)): Promise<void> {
    if (await this.hasAccount()) return;
    const code = this.getSetupCode();
    const rule = '='.repeat(64);
    const lines = [
      '',
      rule,
      '',
      '   INKER HAS NO ACCOUNT YET',
      '',
      '   Open Inker in your browser and create your account.',
      '   It asks for this code:',
      '',
      `          setup code: ${code}`,
      '',
      ...(this.pinAccepted() ? ['   The current ADMIN_PIN works instead of the code too.', ''] : []),
      '   The code works once, and only until the account exists.',
      '   A new one is made at every start until then.',
      '',
      rule,
      '',
    ];
    // Bold yellow when the log goes to a terminal or docker logs; plain text otherwise.
    const color = process.env.NO_COLOR ? (t: string) => t : (t: string) => `\x1b[1;33m${t}\x1b[0m`;
    write(lines.map((line) => (line ? color(line) : line)).join('\n') + '\n');
  }

  private claimIsValid(claim: string): boolean {
    const given = claim.trim();
    const code = this.getSetupCode();
    const normalize = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (normalize(given).length > 0 && safeEqual(normalize(given), normalize(code))) return true;
    const pin = this.legacyPin();
    return pin !== undefined && safeEqual(given, pin);
  }

  /** ADMIN_PIN of an install from before accounts; 1111 is public, so it proves nothing. */
  private legacyPin(): string | undefined {
    const pin = this.config.get<string>('admin.pin')?.trim();
    return pin && pin !== '1111' ? pin : undefined;
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= Bun.password.hash(DUMMY_HASH_INPUT, { algorithm: 'argon2id' });
    return this.dummyHash;
  }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
