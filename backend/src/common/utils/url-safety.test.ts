import { describe, it, expect } from 'bun:test';
import { assertRedirectAllowed, gotoSafely, isAlwaysBlockedIp, isPrivateIp, safeRequest, validateUrlSafety } from './url-safety';

const LOCAL = { allowLocalNetwork: true };
const STRICT = { allowLocalNetwork: false };

describe('validateUrlSafety', () => {
  it('refuses private addresses unless the local network is allowed, and says how to allow them', async () => {
    await expect(validateUrlSafety('http://192.168.1.10:3000', STRICT)).rejects.toThrow('Allow local network addresses');
    await expect(validateUrlSafety('http://10.0.0.5/api', STRICT)).rejects.toThrow('private IP');
    await validateUrlSafety('http://192.168.1.10:3000', LOCAL);
    await validateUrlSafety('http://10.0.0.5/api', LOCAL);
  });

  it('always refuses Inker itself and the cloud metadata service, even with the local network allowed', async () => {
    for (const url of ['http://127.0.0.1:3002/api', 'http://127.1.2.3/', 'http://[::1]:3002/', 'http://0.0.0.0/', 'http://169.254.169.254/latest/meta-data']) {
      await expect(validateUrlSafety(url, LOCAL)).rejects.toThrow();
    }
  });

  it('always refuses internal service names and other protocols', async () => {
    await expect(validateUrlSafety('http://localhost:3000', LOCAL)).rejects.toThrow('internal services');
    await expect(validateUrlSafety('file:///etc/passwd', LOCAL)).rejects.toThrow('Only HTTP');
    await expect(validateUrlSafety('not a url', LOCAL)).rejects.toThrow('Invalid URL');
  });

  it('refuses an IPv6 literal on the local network (brackets used to hide it)', async () => {
    await expect(validateUrlSafety('http://[fd00::1]/', STRICT)).rejects.toThrow('private IP');
  });

  it('lets a public address through', async () => {
    await validateUrlSafety('https://93.184.215.14/', STRICT);
  });
});

describe('address ranges', () => {
  it('isAlwaysBlockedIp covers loopback and metadata only', () => {
    expect(['127.0.0.1', '::1', '::ffff:127.0.0.1', '169.254.169.254', '0.0.0.0'].every(isAlwaysBlockedIp)).toBe(true);
    expect(['192.168.1.10', '10.0.0.1', '8.8.8.8', '169.254.10.10'].some(isAlwaysBlockedIp)).toBe(false);
    expect(isPrivateIp('169.254.10.10')).toBe(true);
  });
});

describe('safeRequest', () => {
  it('refuses before connecting', async () => {
    await expect(safeRequest('http://192.168.1.10/', {}, STRICT)).rejects.toThrow('private IP');
    await expect(safeRequest('http://127.0.0.1:3002/api/devices', {}, LOCAL)).rejects.toThrow('Inker itself');
  });
});

describe('assertRedirectAllowed', () => {
  it('refuses redirects to raw refused IPs and blocked names', () => {
    expect(() => assertRedirectAllowed('127.0.0.1', LOCAL)).toThrow('Inker itself');
    expect(() => assertRedirectAllowed('[::1]', LOCAL)).toThrow('Inker itself');
    expect(() => assertRedirectAllowed('localhost', LOCAL)).toThrow('internal service');
    expect(() => assertRedirectAllowed('192.168.1.1', STRICT)).toThrow('private IP');
    expect(() => assertRedirectAllowed('192.168.1.1', LOCAL)).not.toThrow();
    expect(() => assertRedirectAllowed('example.com', STRICT)).not.toThrow();
  });
});

describe('gotoSafely', () => {
  const fakePage = () => {
    const handlers: ((r: any) => void)[] = [];
    const log: string[] = [];
    return {
      log,
      setRequestInterception: async () => {},
      on: (_: 'request', h: (r: any) => void) => handlers.push(h),
      goto: async () => 'loaded',
      request: async (url: string) => {
        await new Promise<void>((done) => {
          const r = {
            url: () => url,
            continue: () => { log.push(`continue ${url}`); done(); },
            abort: () => { log.push(`abort ${url}`); done(); },
          };
          handlers.forEach((h) => h(r));
        });
      },
    };
  };

  it('refuses to open a refused page at all', async () => {
    const page = fakePage();
    await expect(gotoSafely(page, 'http://192.168.1.10:3000/d/abc', STRICT)).rejects.toThrow('private IP');
  });

  it('checks every request the page makes', async () => {
    const page = fakePage();
    expect(await gotoSafely(page, 'http://192.168.1.10:3000/d/abc', LOCAL)).toBe('loaded');
    await page.request('http://192.168.1.10:3000/public/app.js');
    await page.request('http://127.0.0.1:3002/api/devices');
    await page.request('http://169.254.169.254/latest/meta-data');
    await page.request('data:image/png;base64,AAAA');
    expect(page.log).toEqual([
      'continue http://192.168.1.10:3000/public/app.js',
      'abort http://127.0.0.1:3002/api/devices',
      'abort http://169.254.169.254/latest/meta-data',
      'continue data:image/png;base64,AAAA',
    ]);
  });
});
