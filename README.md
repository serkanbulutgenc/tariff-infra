# tariff-infra

## Run the whole stack locally

Needs Docker, pnpm and a `tariff-back` checkout next to this repo (or set
`TARIFF_BACK_DIR`).

```bash
pnpm --dir e2e exec playwright install chromium   # once, after the first install
./scripts/e2e.sh            # start, load synthetic data, test, tear down
KEEP=1 ./scripts/e2e.sh     # leave it running on http://localhost:8080
```

Sign-up is on locally (`MEMBERSHIP_ENABLED`, off in production), and the mails
with the codes are caught at http://localhost:8025 (`MAIL_PORT`). The management
panel (`ADMIN_PANEL_ENABLED`) is on too; see
[Yönetici](docs/server-setup.md#yönetici) for how a Hesap gets into it.

The images default to `ghcr.io/serkanbulutgenc/tariff-{back,front}:main`. To test
local changes, build them and set `BACK_IMAGE` and `FRONT_IMAGE`:

```bash
docker build -f compose/production/django/Dockerfile -t tariff-back:dev ../tariff-back
docker build -t tariff-front:dev ../tariff-front
BACK_IMAGE=tariff-back:dev FRONT_IMAGE=tariff-front:dev ./scripts/e2e.sh
```

## Production

See [docs/server-setup.md](docs/server-setup.md) for server preparation and deploys.

Set up the encrypted off-site backup to Google Drive from your laptop with
`./scripts/drive-backup-setup.sh`.
