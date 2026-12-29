import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'bun:test';
import { createSocket, Socket } from 'dgram';
import sharp from 'sharp';
import { ScreenRendererService } from './screen-renderer.service';

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Each test draws a page and waits for what the page might send.
const TEST_TIME = 15_000;

describe('ScreenRendererService', () => {
  const renderer = new ScreenRendererService({} as any, {} as any, {} as any, {} as any);
  let homeDevice: ReturnType<typeof Bun.serve>;
  let udpDevice: Socket;
  let calls: string[] = [];

  beforeAll(async () => {
    homeDevice = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(request, server) {
        calls.push(new URL(request.url).pathname);
        if (server.upgrade(request)) return;
        return new Response('private', { headers: { 'Access-Control-Allow-Origin': '*' } });
      },
      websocket: { message() {} },
    });
    udpDevice = createSocket('udp4');
    udpDevice.on('message', () => calls.push('udp'));
    await new Promise<void>((resolve) => udpDevice.bind(0, '127.0.0.1', resolve));
  });

  // Starting Chrome can take longer than a test may (5 s by default), more so on a CI
  // runner. A start cut off by a test's time limit leaves the browser unusable for the
  // tests after it, so start it once here, with time to spare.
  beforeAll(async () => {
    await renderer.getBrowser();
  }, 60_000);

  beforeEach(() => {
    calls = [];
  });

  afterAll(async () => {
    await renderer.onModuleDestroy();
    homeDevice?.stop(true);
    udpDevice?.close();
  });

  const address = () => `127.0.0.1:${homeDevice.port}`;
  const inOpenedWindow = (script: string) =>
    `<script>window.open(URL.createObjectURL(new Blob([${JSON.stringify(`<script>${script}`)} + '</' + 'script>'], { type: 'text/html' })));</script>`;

  describe('renderHtmlToPng', () => {
    it('should draw what a script in the page adds', async () => {
      const html = `<body style="margin:0"><script>document.body.style.background = 'rgb(255, 0, 0)'</script></body>`;
      const png = await renderer.renderHtmlToPng(html, 20, 10);

      const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height, ...data.subarray(0, 3)]).toEqual([20, 10, 255, 0, 0]);
    }, TEST_TIME);

    it.each([
      ['a request from the page', () => `<script>fetch('http://${address()}/page')</script>`],
      ['a request from a window it opens', () => inOpenedWindow(`fetch('http://${address()}/window')`)],
      ['a window opened on another server', () => `<script>window.open('http://${address()}/direct')</script>`],
      ['a web socket', () => `<script>new WebSocket('ws://${address()}/socket')</script>`],
      ['a web socket from a window it opens', () => inOpenedWindow(`new WebSocket('ws://${address()}/socket')`)],
      [
        'a peer connection',
        () => `<script>
          const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udpDevice.address().port}' }] });
          peer.createDataChannel('data');
          peer.createOffer().then((offer) => peer.setLocalDescription(offer));
        </script>`,
      ],
      [
        'a peer connection from a frame it adds',
        () => `<script>
          const frame = document.createElement('iframe');
          document.body.appendChild(frame);
          const peer = new frame.contentWindow.RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${udpDevice.address().port}' }] });
          peer.createDataChannel('data');
          peer.createOffer().then((offer) => peer.setLocalDescription(offer));
        </script>`,
      ],
      [
        'a window opened from a frame it adds',
        () => `<script>
          const frame = document.createElement('iframe');
          document.body.appendChild(frame);
          frame.contentWindow.open('http://${address()}/frame-window');
        </script>`,
      ],
    ])('should not reach the network through %s', async (_way, script) => {
      await renderer.renderHtmlToPng(`<body>${script()}<img src="data:,"></body>`, 20, 10);
      await pause(1000);

      expect(calls).toEqual([]);
    }, TEST_TIME);

    it('should close every window the page opened', async () => {
      const browser = await renderer.getBrowser();
      const before = (await browser.pages()).length;
      await renderer.renderHtmlToPng(`<body>${inOpenedWindow('setInterval(() => {}, 100)')}</body>`, 20, 10);
      await pause(500);

      expect((await browser.pages()).length).toBe(before);
    }, TEST_TIME);
  });
});
