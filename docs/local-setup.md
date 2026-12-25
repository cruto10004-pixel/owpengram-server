# Local setup

This guide shows the shortest safe path for running owpengram-server on a
development machine or a small test server.

## 1. Prepare local configuration

The repository intentionally tracks only `.env.example`. Your real `.env` is
ignored by Git and must not be committed.

Linux / macOS:

```bash
cp .env.example .env
${EDITOR:-nano} .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
notepad .env
```

If you prefer a different config filename, set `TELESRV_CONFIG` as a process
environment variable before starting the server.

## 2. Set the network values

Review at least these values in `.env`:

- `TELESRV_LISTEN` is the MTProto bind address. `.env.example` defaults to
  `127.0.0.1:2398` so the copied development configuration is loopback-only;
  use `0.0.0.0:2398` only when external clients must connect to this host.
- `TELESRV_ADVERTISE_IP` must be a client-reachable IPv4 or IPv6 address, not a
  DNS name. Use `127.0.0.1` only when the patched client runs on the same
  machine. Use a LAN or public IP for phones, other computers, or remote tests.
- `TELESRV_PUBLIC_BASE_URL` and `TELESRV_PUBLIC_WEB_BASE_URL` are HTTP(S) URLs
  used in generated public links. Put hostnames here, not in
  `TELESRV_ADVERTISE_IP`.
- `TELESRV_DEV_AUTH_CODE=12345` is convenient for local development but must not
  be exposed as a production login code. The fixed-code `development` OTP
  provider only starts on a loopback `TELESRV_LISTEN` with
  `TELESRV_ALLOW_INSECURE_DEVELOPMENT_AUTH=true` (both enabled in
  `.env.example` for local development) and is refused in production
  configuration mode. Before binding a non-loopback listener, switch to
  `TELESRV_PHONE_CODE_DELIVERY_PROVIDER=webhook` with a configured
  `TELESRV_OTP_WEBHOOK_URL`, and never reverse-proxy or port-forward a listener
  that still runs the fixed development code.

## 3. Choose the database

Set `TELESRV_POSTGRES_MODE` in `.env`:

- `embedded` (the default for a new install) uses the built-in PostgreSQL.
  `owpengram-ctl` starts it before the server, so run the server through
  `./owpengram-server.sh` / `owpengram-server.bat` rather than directly.
- `external` uses a PostgreSQL you run, at `TELESRV_POSTGRES_DSN`. For a
  throwaway one in Docker, the example compose file exposes it on
  `127.0.0.1:5432` with the DSN from `.env.example`:

  ```bash
  docker compose -f deploy/docker-compose.yml up -d
  ```

  The server never starts it; keep it running.

## 4. Build and run the server

With the built-in PostgreSQL, use the launcher (it builds and runs everything):
`./owpengram-server.sh` or `.\owpengram-server.bat`. To run the server binary by
hand, use an external PostgreSQL:

Linux / macOS:

```bash
go build -o bin/owpengram-server ./cmd/telesrv
./bin/owpengram-server
```

Windows PowerShell:

```powershell
go build -o bin/owpengram-server.exe ./cmd/telesrv
.\bin\owpengram-server.exe
```

## 5. First-start checklist

After startup, confirm:

- migrations completed successfully;
- `data/server_rsa.pem` was created if it did not already exist;
- MTProto is listening on `TELESRV_LISTEN`;
- the Postgres connection is healthy;
- patched clients use the matching DC address, port, and server RSA key.

For the complete configuration reference, see
[`docs/configuration.en.md`](configuration.en.md).

## 6. Importing the official Star-gift catalog (optional)

The admin panel can import official gifts explicitly and hash-verified, but it
reads them from a snapshot directory rather than from Telegram directly —
pointed at by `TELESRV_OFFICIAL_GIFTS_DIR` (`data/official-gifts` by default).
An empty or absent directory just means the import screen has nothing to offer;
nothing else in the panel depends on it.

To fill one, run `cmd/giftfetch`. It needs an authorized **user** session, which
you get with a QR login — no phone number, no SMS code:

```sh
SESSION=/root/.giftfetch.session go run ./cmd/giftfetch -login-qr
# scan the code: Telegram -> Settings -> Devices -> Link Desktop Device

SESSION=/root/.giftfetch.session go run ./cmd/giftfetch \
    -out /opt/gramsrv/data/official-gifts
```

The session file is a live account credential; keep it outside the repository
and out of version control. Full flag reference, the snapshot layout and the
validation the fetcher performs are in [`docs/giftfetch.md`](giftfetch.md).

## 7. Sticker, emoji and reaction seeds (optional)

Without a seed directory (`TELESRV_STICKER_SEED_DIR`, `data/sticker-seed` by
default) the server has no reactions, custom emoji or sticker sets. Export them
from official Telegram with `cmd/stickerfetch`, using the same kind of session:

```sh
SESSION=/root/.giftfetch.session go run ./cmd/stickerfetch data/sticker-seed reactions
SESSION=/root/.giftfetch.session go run ./cmd/stickerfetch -timeout 3h \
    data/sticker-seed/telegram_emoji_export featured_emoji
```

The directory layout, all set specs and the thumbnail requirements are in
[`docs/stickerfetch.md`](stickerfetch.md).
