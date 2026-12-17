# Server setup

Done once, by the repo owner, before the first deploy.

## Checklist

1. Clone the public repo into a fixed directory as the deploy user:
   `git clone https://github.com/serkanbulutgenc/tariff-infra.git`
2. Run `./scripts/server-setup.sh` and work through every "TO DO" until it says
   `Ready.` It creates `~/tariff/server.env`; see `env/server.env.example`.
3. Keep a copy of `~/tariff/server.env` off the server.
4. Add the DNS A record and confirm that ports 80 and 443 are open to it.
5. Create the deploy SSH key. Put the public key in `authorized_keys` as the
   script shows, and the private key and the server's host key in GitHub Actions
   secrets.
6. Set up the external uptime monitor, the backup ping service and Sentry.

## Host names

`SITE_HOSTS` in `~/tariff/server.env` lists the public host names. Caddy serves
all of them. The first is the canonical one: the health check asks for it, and
canonical links, `sitemap.xml` and `robots.txt` point to it whichever name a
visitor used. After changing it, deploy again.

## Deploying

Deploys are made by `.github/workflows/deploy.yml`, one at a time:

- `tariff-back` and `tariff-front` ask for one after publishing an image. The
  other app stays at the commit that is live.
- A push to `main` here deploys again with the commits that are live.
- Actions → Deploy → Run workflow deploys given commits; a blank field keeps
  the one that is live. Use it to go back to old commits.

Every run first starts the whole stack from the exact images and tests it end to
end; only if that passes does the workflow connect to the server. What is live
is the newest successful `production` Deployment on GitHub, written after
`deploy.sh` succeeds. If two images are published at about the same time, a run
can be replaced by the next one; the run that follows asks again for the app
that was passed over, unless a manual deploy chose an older commit after that
image was published.

The secrets are `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_SSH_TARGET` and
`DEPLOY_SSH_PORT` here, and `TARIFF_INFRA_DISPATCH_TOKEN` in the app repos.

## Deploying by hand on the server

Only for an emergency: GitHub is not told, so the next automatic deploy starts
from what GitHub recorded.

```sh
./scripts/deploy.sh <back_tag> <front_tag> <infra_sha>   # full commit SHAs
```

The script checks out `infra_sha`, which must be on `main`. It dumps the
database before pending migrations, replaces the containers, installs the Caddy
site block and waits for `https://<first host>/api/health/` and `/` to answer
200. If they do not within 120 seconds it returns to the last release that did,
listed in `~/tariff/releases.log`. The database is not rolled back, so
migrations must stay compatible with the release before them.

The first release has nothing to return to. It needs a front-end image that
answers 200 on `/` before any tariff data is published.

## Backups

`scripts/backup.sh` dumps the database (`pg_dump --format custom`) to
`BACKUP_DIR` on the data disk as `nightly-<UTC time>.dump`, keeps the newest 14,
and then pings `BACKUP_PING_URL` if it is set, only after a successful dump.
`deploy.sh` writes `pre-migration-<UTC time>.dump` there before pending
migrations and keeps the newest 5 (the same script prunes both). Elasticsearch
is not backed up.

Crontab of the deploy user (`crontab -e`); the full path avoids a surprise
working directory, and cron's silence is the alarm, so the ping service should
alert when the ping is late:

```cron
15 2 * * * /home/<user>/tariff-infra/scripts/backup.sh >>/home/<user>/tariff/backup.log 2>&1
```

Set `BACKUP_PING_URL`, `SENTRY_DSN_BACK` and `SENTRY_DSN_FRONT` in
`~/tariff/server.env` when those services exist (the DSNs take effect on the
next deploy). Copy a dump
off the server now and then: the data disk is the same machine.

### Restoring

`scripts/restore.sh` loads a dump into a disposable database, `tariff_restore`,
by default. Rehearse it this way, and check the data, before you need it:

```sh
./scripts/restore.sh /path/to/nightly-20260101T021500Z.dump
docker exec tariff-tariff-postgres-1 psql -U tariff -d tariff_restore -c 'select count(*) from tariff_node'
docker exec tariff-tariff-postgres-1 psql -U tariff -d postgres -c 'drop database tariff_restore'
```

To replace the live database, which stops `tariff-django` and `tariff-front`
and leaves them stopped:

```sh
./scripts/restore.sh --replace-live /path/to/dump
```

Check the data, then deploy again (Actions → Deploy → Run workflow) to start
the containers. A dump older than the current migrations may need the release
that made it: redeploy those commits first.

Container logs are rotated by Docker: 5 files of 10 MB per service.

## Loading tariff data

`scripts/golive-setup.sh` walks through all of this from your laptop, for the
first go-live and for each yearly import: upload, dry runs, imports, a restore
rehearsal with the new data, publish, a hand check of the live site, and keeping
the files off the server. Run it with the three corrected files at hand. The
commands below are what it runs.

The containers are named by compose, so these need no image tags:

```sh
docker cp tree.json tariff-tariff-django-1:/tmp/tree.json
docker cp rates.csv tariff-tariff-django-1:/tmp/rates.csv
docker cp groups.csv tariff-tariff-django-1:/tmp/groups.csv
docker exec tariff-tariff-django-1 python manage.py import_tariff /tmp/tree.json --edition 2026 --dry-run
docker exec tariff-tariff-django-1 python manage.py import_tariff /tmp/tree.json --edition 2026
docker exec tariff-tariff-django-1 python manage.py import_rates /tmp/rates.csv --edition 2026 --dry-run
docker exec tariff-tariff-django-1 python manage.py import_rates /tmp/rates.csv --edition 2026
docker exec tariff-tariff-django-1 python manage.py publish_edition 2026
```

`import_rates` reads `groups.csv` from the directory of `rates.csv`. Its dry run
checks the codes against the imported tree. Publishing is refused until the
edition has both; importing the tree again removes the rates.

`publish_edition` also builds the search index, and is cancelled if it cannot:
`tariff-tariff-elasticsearch-1` must be healthy (`docker ps`). Elasticsearch is
not backed up. To rebuild a lost index, or to give one to an edition published
before search existed, run `publish_edition` for the current year again. Going
back to an earlier year is the same command with that year.

## Rehearsing a deploy

On a development machine, after committing:

```sh
./scripts/rehearse-deploy.sh <back_tag> <front_tag>
```

It runs `deploy.sh` against a stand-in Caddy, with a fake `curl`, so the real
HTTP check is only exercised on the server.
