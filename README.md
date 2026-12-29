<a href="https://buymeacoffee.com/wojo_o"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="40"></a>

# Inker v0.8.0

> [!IMPORTANT]
> **0.8.0 is a security release. Please update.** Versions 0.3.0 to 0.7.0 let anyone who could reach
> the web port replace the data of a plugin without signing in, through `/api/plugins/webhooks/…`. A
> script in that data then ran in the server's browser while the picture was drawn and could reach other
> devices on your network
> ([GHSA-83wg-xjrp-3cg3](https://github.com/usetrmnl/inker/security/advisories/GHSA-83wg-xjrp-3cg3)).
> 0.8.0 removes that address, and pictures built from plugin data are drawn in a browser without network
> (see [How pictures are drawn](#network-access)).
>
> 0.8.0 also signs in with a username and password instead of the PIN (see
> [First start](#first-start-create-your-account)) and encrypts every stored secret with a random key of its
> own (see [Stored secrets](#stored-secrets)).
>
> Versions before 0.7.0 also let anyone download the database
> ([GHSA-ccc7-65g6-m2fv](https://github.com/usetrmnl/inker/security/advisories/GHSA-ccc7-65g6-m2fv)) and read the
> server's settings, including the PIN, through an image proxy
> ([GHSA-p34f-mxq6-48h8](https://github.com/usetrmnl/inker/security/advisories/GHSA-p34f-mxq6-48h8)). If your
> Inker could be reached by anyone you don't trust, **replace every token and key stored in Inker** (data source
> headers, plugin API keys, Grafana keys and similar) and re-enter the new ones.

Self-hosted e-ink device management server built for the homelab community. Works with [TRMNL](https://usetrmnl.com/) devices — including the 7.5″ **OG** (800×480, 1-bit) and the 10.3″ **TRMNL X** (1872×1404, 16-level grayscale) — and any BYOD e-ink display. Design screens, create custom widgets with live data from your local network, and manage your displays from a modern web interface.

Inker is heading in its own direction — focusing on homelab integrations like server monitoring, smart home dashboards, network stats, and self-hosted service displays. TRMNL device compatibility is maintained, but the plugin ecosystem will be Inker-native.

![Dashboard](https://github.com/user-attachments/assets/fd9affac-5c57-4448-9338-ea8f83add08a)

Support project that uses inker:
- https://3dpm.ru/en/open_projects/ESPHome-TRMNL_7+5/

## Features

- **Screen Designer** — Drag & drop widget placement, snap guides, freehand drawing, auto-fit zoom for any resolution
- **Built-in Widgets** — Clock, date, calendar, text, weather, countdown, days until, QR code, image, GitHub stars, battery, WiFi, device info
- **Calendar Widget** — Monthly calendar with localized month/day names, weekend highlight, dividing lines, and adjustable font size
- **Custom Widgets** — Connect to any JSON API or RSS feed (including local network sources), JavaScript transformations, grid layouts with word-wrapped cells
- **Plugins** — Grafana panel integration with dashboard picker, live preview, and section grid compositing. More homelab-native plugins coming soon!
- **TRMNL OG & X** — Automatic model detection; full **TRMNL X** support (10.3″, 1872×1404, 16-level grayscale) alongside the 7.5″ OG (800×480, 1-bit)
- **Playlists** — Rotate multiple screens on devices automatically, with optional **TRMNL X touch-bar** tap-to-advance (per playlist)
- **Device Management** — Auto-provisioning, firmware support, real-time status, logs
- **BYOD Support** — Register any e-ink device manually with custom screen resolution
- **Custom Ports** — Run on any port with Docker port mapping (e.g. `800:80`)

## Screenshots

| Devices | Screens | Screen Designer |
|:-:|:-:|:-:|
| ![Devices](https://github.com/user-attachments/assets/e6ba89e7-7bac-419e-bb2e-54a1c0350e07) | ![Screens](https://github.com/user-attachments/assets/510c7d5c-730a-457d-af7d-50ee04b2dc43) | ![Screen Designer](https://github.com/user-attachments/assets/0e4fb32a-bde5-475f-8800-49b06cfce2e9) |

| List of sources | Custom Data Sources | Custom Widgets |
|:-:|:-:|:-:|
| ![Extensions](https://github.com/user-attachments/assets/534b5104-8f1c-4a42-8c58-f2cef74dbc92) | ![Custom data sources](https://github.com/user-attachments/assets/03ed0dc8-7ae0-44fa-ace7-890b5ec8f385) | ![Custom widgets](https://github.com/user-attachments/assets/0eb10812-568a-46db-b58e-7e82c19ea403) |

<div align="center">

| Grafana Plugin |
|:-:|
| <img width="735" height="559" alt="image" src="https://github.com/user-attachments/assets/4312d7c6-7b99-45d6-bb27-5b0f902f60c9" /> |

</div>

| #1 Example Grafana | #2 Example Grafana |
|:-:|:-:|
|<img width="800" height="480" alt="image" src="https://github.com/user-attachments/assets/4073360a-470b-4fd2-ae4c-362e71b3467e" />|<img width="800" height="480" alt="image" src="https://github.com/user-attachments/assets/224994f6-27e4-41c0-9a0c-7b88598b6c22" />|

## Quick start & Technical information

### Docker Run

```bash
docker run -d \
  --name inker \
  --restart unless-stopped \
  -p 0.0.0.0:80:80 \
  -v inker_uploads:/app/uploads \
  wojooo/inker:latest
```

### Docker Compose

```yaml
# docker-compose.yml
services:
  inker:
    image: wojooo/inker:latest
    container_name: inker
    restart: unless-stopped
    ports:
      - "0.0.0.0:80:80"
    volumes:
      - uploads_data:/app/uploads
    environment:
      TZ: UTC

volumes:
  uploads_data:
```

```bash
docker compose up -d
```

### First start: create your account

Open **http://your-server-ip**. Inker has no account yet and asks you to create one: a username and a password of at
least 8 characters. To prove the Inker is yours, it asks for the **setup code** it prints in its log:

```bash
docker logs inker | grep "setup code"
```

**Upgrading from a version with `ADMIN_PIN`?** The PIN no longer signs in. On the first visit after the update, create
the account with the setup code, or with the `ADMIN_PIN` your Inker was started with (unless that was the default
`1111`, which everyone knows). Afterwards you can remove `ADMIN_PIN` from your setup.

**Forgot the password?** This deletes the account (only the username and password; devices, screens and all other data
stay), and Inker asks to create it again with a new setup code:

```bash
docker exec -it inker inker-reset-password
```

Change the password under **Settings → Account**. Inker is meant for your home network: don't expose it to the internet
without a VPN or an authenticating reverse proxy in front.

> **Database:** Inker uses an embedded **SQLite** database stored at `/app/uploads/inker.db` on the `uploads` volume — there's no separate database server to run or manage. Back up the `uploads` volume to back up all your data: it also holds `.inker-key`, the key to the stored secrets (see [Stored secrets](#stored-secrets)). The database is never served over the web; only the picture and firmware folders in `uploads/` are.

## Network access

**By default, Inker only works on your local network.** It answers devices on your LAN, in Docker and on a VPN (for
example Tailscale or WireGuard). Every connection from the internet gets a "local network only" page instead, whether
it comes through a port forward, a public reverse proxy or a tunnel.

**To reach Inker from outside your home, use a VPN.** Once connected, open Inker as usual. A TRMNL at another location
works the same way, as long as it reaches Inker through a VPN.

How it decides: Inker looks at the visitor's address. Private addresses (`192.168.x.x`, `10.x.x.x`,
`172.16–31.x.x`, `100.64–127.x.x` and their IPv6 equivalents) are let in. Behind a reverse proxy on your network, the
real visitor's address is read from the `X-Forwarded-For` header, and that header is trusted only from private addresses.

Two limits:
- A reverse proxy on your network that does not send `X-Forwarded-For` hides the real visitor, so every visitor
  looks local. Standard proxies (Nginx Proxy Manager, Caddy, Traefik, Cloudflare Tunnel) send it.
- Docker hands IPv6 visitors over with its own address. That's why the examples above publish the port on IPv4 only
  (`0.0.0.0:80:80`). Keep that form if you write your own setup.

**To open Inker to the internet anyway**, set `LOCAL_NETWORK_ONLY=false`. Anyone who finds it can then try to sign
in, and a signed-in admin can run code inside the container, so use a long password, and preferably put an
authenticating reverse proxy in front. A VPN is still the safer way.

**Names Inker answers.** The web app and its API answer IP addresses, `localhost`, single names such as `inker`, and
home-network names ending in `.local`, `.lan`, `.home`, `.home.arpa` or `.internal`. That stops other websites from
pointing their own name at your Inker (DNS rebinding). If you open Inker under a domain name, for example
`inker.example.com` through a reverse proxy, add it to `ALLOWED_HOSTS`; otherwise you get "Inker does not answer the
name …". Devices are not affected: their paths work under any name.

**Addresses Inker fetches.** Data sources, plugins and Grafana only reach addresses on the internet. To use a
service on your own network (Home Assistant, n8n, a Grafana server), turn on **Allow local network addresses** in
Settings. Inker itself (`localhost`, `127.0.0.1`) and the cloud metadata address stay blocked either way, so give
your Grafana by its network address, e.g. `http://192.168.1.10:3000`.

**How pictures are drawn.** Inker draws screens and plugins in a headless Chromium inside the container. Pages
drawn from a template and data have no network at all: everything they show is fetched before, under the rules
above, so a script that arrives in plugin data cannot reach anything. Pages loaded from an address (Grafana
panels, screens from a URL) reach only what that address and the rules above allow. No drawn page can open
windows, and each one is closed with everything it started once the picture is done.

## Stored secrets

Data source headers, plugin API keys, OAuth tokens and the GitHub token are stored encrypted
(AES-256-GCM). At first start Inker makes a random key and keeps it in `uploads/.inker-key`, next to the
database, readable only by the user Inker runs as. A copy of the database on its own does not give the
secrets away; the database and the key file together do, so keep backups of the `uploads` volume private.

To keep the key somewhere else, set `ENCRYPTION_KEY` to a long random value (for example from
`openssl rand -hex 32`). Inker then encrypts with that key, and at start re-encrypts what was made with the key
file. When updating from a version before 0.8.0, Inker encrypts what was stored in plain text and
re-encrypts what was made with the old PIN-based key, once, at the first start.

If the key is lost, Inker still runs, but the stored secrets can't be opened: it says so in its log, and
you re-enter them.

## Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| `ADMIN_PIN` | No longer signs in. Only on an upgraded install: may be used once, instead of the setup code, to create the account (not `1111`). | none |
| `ENCRYPTION_KEY` | Optional. Your own key for the stored secrets, instead of the random one in `uploads/.inker-key`. Keep it: without it the secrets can't be opened. | none (random key file) |
| `TZ` | Timezone for widgets | `UTC` |
| `INKER_PORT` | External port (for custom port mapping, e.g. `INKER_PORT=800`) | `80` |
| `LOCAL_NETWORK_ONLY` | Answer only the local network, Docker and VPNs. `false` lets the internet in too (see [Network access](#network-access)). | `true` |
| `ALLOWED_HOSTS` | Domain names you open Inker under, comma-separated (e.g. `inker.example.com`; `.example.com` covers every name below it). IPs and home-network names always work, and so does the host of `API_URL` (see [Network access](#network-access)). | none |
| `CORS_ORIGINS` | Other websites that may use Inker from a browser, comma-separated (e.g. `https://ha.example.com`). Avoid `*`: it lets every website you visit use Inker through your browser. | Inker's own pages only |

Pass with `-e`:
```bash
docker run -d \
  --name inker \
  --restart unless-stopped \
  -p 0.0.0.0:80:80 \
  -e TZ=Europe/Warsaw \
  -v inker_uploads:/app/uploads \
  wojooo/inker:latest
```

### Build from source

```bash
git clone https://github.com/usetrmnl/inker.git
cd inker
docker compose up -d --build
```

## Raspberry Pi / ARM64 (beta)

Inker's Docker image is **multi-architecture** — the same tag runs on both x86-64 servers and 64-bit ARM boards like the Raspberry Pi. Docker automatically pulls the correct build for your hardware, so the install command is identical:

```bash
docker run -d \
  --name inker \
  --restart unless-stopped \
  -p 0.0.0.0:80:80 \
  -v inker_uploads:/app/uploads \
  wojooo/inker:latest
```

**Requirements:**
- A **64-bit** OS (Raspberry Pi OS 64-bit or Debian arm64) — 32-bit installs are **not** supported.
- Raspberry Pi 4 or 5 recommended (screen rendering runs a headless Chromium).

> **Beta:** ARM64 support is new and hasn't been fully verified on every Pi setup yet. If something doesn't work, please [open an issue](https://github.com/usetrmnl/inker/issues) with your Pi model and OS version — feedback is welcome.

## Updating

```bash
docker compose pull
docker compose up -d
```

All data (screens, devices, playlists, settings) is preserved — database schema updates are applied automatically on startup.

> **Warning:** Never use `docker compose down -v` to update — the `-v` flag deletes all volumes and you will lose your data.

## Troubleshooting

If something isn't working after an update or on first run, reset the volumes and start fresh:

```bash
docker compose down -v
docker compose up -d
```

> **Note:** This removes all data (database, uploads). Only use on a fresh install or when you don't mind losing data.

## Testing

```bash
cd backend && bun test
cd frontend && bun run test
```

## Version number

The version is written in one place: the `VERSION` file. The app reads it from there (the version next to
"System Online", the update check, the API docs). To release a new version, change `VERSION`, then run
`bun scripts/sync-version.ts`, which copies it into this README's title and both `package.json` files. The
backend tests fail if one of them was left behind.

## License

Source Available — see [LICENSE](LICENSE) for details.
