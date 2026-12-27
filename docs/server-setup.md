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
7. Set up the nightly account clean-up (below).

## Uptime monitor

Two monitors in the outside service (UptimeRobot), both type HTTP(s), interval
5 minutes, alerting your e-mail. `scripts/monitoring-setup.sh` walks through it;
a monitor made before the second one existed has to be added by hand.

| URL | Alarm means |
| --- | --- |
| `https://<first host>/api/health/` | the site is down: Django or the database does not answer |
| `https://<first host>/api/health/redis/` | Redis is unreachable or refuses writes: reading still works, but signing in and up do not (429) |

Both answer 200 when well and 503 when not. Nothing else may ask for the Redis
address: a container health check or a deploy that did would treat a Redis
outage as a site outage. (The worker's own health check does need Redis; a
deploy ignores it while Redis does not answer.) Add that monitor once the release that has the address
is live; before that it answers 404.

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

## Worker

`tariff-worker` runs the long jobs, one at a time, from a queue in Redis (ADR
0004). It is the back-end image with a 512 MB memory limit, as the server is
shared. A deploy waits for it to take jobs and rolls back if it does not.

What became of each job is in the database (`/admin`, Jobs). A job cut short by a
restart, a deploy or the memory limit shows as failed and is not run again. One
that was still waiting when Redis restarted is lost and stays "Sırada" (queued).

```bash
docker logs --tail 100 tariff-tariff-worker-1
```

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

## Membership

`MEMBERSHIP_ENABLED` in `~/tariff/server.env` switches sign-up and login, for the
API and the site together. Unset means off: `/api/auth/` and `/api/v1/me/`
answer 404 and the site shows nothing about accounts. Leave it off until the
go-live ticket; it also needs outgoing e-mail, below.

## Yönetici

A Yönetici is a staff Hesap with an authenticator app (ADR 0003). `/admin` asks
for its code, whether or not the panel is on, and lets nobody in without one.

`ADMIN_PANEL_ENABLED` in `~/tariff/server.env` switches the management panel,
`/yonetim`, for the API and the site together. Unset means off. It also needs
`MEMBERSHIP_ENABLED`. Leave it off until the go-live ticket.

`BTB_ENABLED` in the same file switches the BTB (Bağlayıcı Tarife Bilgisi) tab on
the Kod pages and `/api/v1/btb`. Unset means off, and then the API has no path and
the tab is not there. The sync below does not depend on it: load the data first,
check it, then turn the switch on. Leave it off until the go-live ticket.

`YAZI_ENABLED` in the same file switches the public Yazı pages: `/yazilar`,
`/yazilar/{slug}`, their sitemap file, the three latest on the home page and the
links on the Kod pages. Unset means off, and then each of those is a 404 or simply
not there. It is independent of the panel: the panel can write Yazılar while they
are not shown. Leave it off until the go-live ticket.

Set up the authenticator app from the server's shell. It prints a QR code and
the key, then asks for the code the app shows:

```bash
docker exec -it tariff-tariff-django-1 python manage.py staff_totp you@example.com
```

With the panel on, a staff Hesap can also do this on the site: log in, then open
`/yonetim/kurulum`. Do it as soon as the account exists, so that the password
alone never lets someone else set up theirs.

**Lost phone:** run the same command again to set up a new one, or remove it:

```bash
docker exec tariff-tariff-django-1 python manage.py staff_totp you@example.com --reset
```

Either ends the panel and `/admin` access of every Oturum opened with the old
one. Change the password too if the phone may be in someone else's hands.

## Outgoing e-mail

Verification and password-reset codes go through the GoDaddy mailbox
`bilgi@gtiptr.net` over SMTP (`smtpout.secureserver.net`, port 587, STARTTLS).
The mailbox password is in `server.env`, so re-run the wizard after changing it.
`scripts/email-setup.sh` writes `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`,
`EMAIL_HOST_PASSWORD` and `DEFAULT_FROM_EMAIL` (the bare address) to
`~/tariff/server.env`; a change applies on the next deploy. The sender's name is
set by the back end.

Once deployed, check from the server that Django can send, using your own
address:

```bash
docker exec tariff-tariff-django-1 python manage.py sendtestemail you@example.com
```

It prints nothing on success. The mail should arrive in the inbox, from
"GTİP Tarife Bilgi", with no added footer, tracking image or rewritten link.

## Backups

`scripts/backup.sh` dumps the database (`pg_dump --format custom`) to
`BACKUP_DIR` on the data disk as `nightly-<UTC time>.dump`, keeps the newest 14,
copies it off the server if that is set up (below), and then pings
`BACKUP_PING_URL` if it is set, only after everything before succeeded.
`deploy.sh` writes `pre-migration-<UTC time>.dump` there before pending
migrations and keeps the newest 5 (the same script prunes both). Elasticsearch
is not backed up.

No dump is kept longer than 29 days, whatever the counts allow, so that deleted
data is out of the backups within about 30 days, as `/gizlilik` says. The newest
dump is the exception: it stays until a newer one exists. The nightly run does
this before it dumps, so it also works while `pg_dump` is failing. A dump you
copy elsewhere, or rename, is outside this rule: delete it yourself.

Crontab of the deploy user (`crontab -e`); the full path avoids a surprise
working directory, and cron's silence is the alarm, so the ping service should
alert when the ping is late:

```cron
15 2 * * * /home/<user>/tariff-infra/scripts/backup.sh >>/home/<user>/tariff/backup.log 2>&1
```

The same nightly run drops deletion ledger lines older than 31 days (below), once
the new dump exists.

The same nightly run removes expired Oturum rows (`manage.py clearsessions` in
the django container), so it needs no crontab line of its own. A failure is only
written to `backup.log`; the backup and its ping are unaffected.

Set `BACKUP_PING_URL`, `SENTRY_DSN_BACK` and `SENTRY_DSN_FRONT` in
`~/tariff/server.env` when those services exist (the DSNs take effect on the
next deploy).

### Off-site copy (Google Drive)

The data disk is the same machine, so each nightly dump is also encrypted with
[`age`](https://age-encryption.org) and uploaded with
[`rclone`](https://rclone.org) to a Google Drive account made only for backups.
Set it up once, from your laptop, after `backup.sh` with this feature is
deployed:

```sh
./scripts/drive-backup-setup.sh
```

It covers the Google account (with 2-step verification), our own OAuth client
(`drive.file` scope, consent screen **In production**: in Testing the token dies
after 7 days), the key pair, `~/.config/rclone/rclone.conf` on the server (mode
600), the two settings `BACKUP_AGE_RECIPIENT` and `BACKUP_RCLONE_REMOTE`, and a
first restore rehearsal.

- The server has only the public key. The private key is in the password manager
  and in one offline copy, never on the server. Without it the copies are
  useless.
- Only nightly dumps are uploaded; pre-migration dumps stay on the server.
- Each dump goes with the deletion ledger of that night,
  `nightly-<UTC time>.ledger.age`, kept and removed like the dumps.
- And the pictures and attachments uploaded in the panel (the `media` Docker
  volume, served at `/media/`), as a tar of the whole folder:
  `nightly-<UTC time>.media.age`. It is kept and removed like the dumps, so the
  Drive holds the last 30 nights of uploads (at most 29 days old, except the
  newest). Without this off-site copy the uploads are not backed up at all: the
  volume is on the same disk. An upload made after the last nightly run is lost
  with the server. The copy grows with the uploads (10 MB each at most): watch the
  Drive's free space.
- The newest 30 copies are kept; older ones are deleted for good, not moved to
  Drive's trash. Copies older than 29 days go too, except the newest one, so a
  deleted account is gone from the Drive copies within about 30 days.
- If the upload or removing old copies fails, there is no ping, so the ping
  service raises the alarm. The local dump is kept either way. A missed upload is
  not retried: the next night uploads its own dump.
- Accepted risk: someone who takes over the server can delete the Drive copies.

### Restoring from Drive

Rehearse this before going live, then every three months. It needs nothing from
the old server.

1. Sign in to the backup account at <https://drive.google.com> and download the
   newest `nightly-<UTC time>.dump.age` from the `tariff-backups` folder.
2. On your laptop, put the private key from the password manager in a file only
   you can read, decrypt, and delete the key file:

   ```sh
   (umask 077 && cat >key.txt)   # paste the AGE-SECRET-KEY-1... line, then Ctrl-D
   (umask 077 && age --decrypt --identity key.txt --output restore.dump nightly-<UTC time>.dump.age)
   ```

3. If the old server is lost, also download the newest `.ledger.age` it uploaded
   and decrypt it the same way, to `deletions.log`. Without it, accounts deleted
   since the dump come back. Do the same with the newest `.media.age`, to
   `media.tar`: without it the pictures and attachments of the Yazılar are gone
   (`tar --list --file media.tar` shows what is in it).
4. Copy `restore.dump` to the server and load it with `restore.sh`, as below (into
   the disposable database unless you are replacing lost data), with
   `--ledger deletions.log` if you have one and `--media media.tar` when replacing
   the live data. Deploy first: `restore.sh` needs a release.
5. Delete `key.txt`, `restore.dump` and `media.tar` on both machines.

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

With `--media /path/to/media.tar` (decrypted, from `backup.sh`) it also unpacks the
uploaded pictures and attachments into the `media` volume, after the database. It
only goes with `--replace-live` and only adds files: their names are random and
never reused. Never remove the volume (`docker compose down --volumes`).

### Deleted accounts

Every deleted account (by its owner, the clean-up or Django Admin) leaves a line
in the deletion ledger: its number and the time, nothing else. The ledger is a
file on the `deletion-ledger` Docker volume, outside the database. After loading a
dump, `restore.sh` migrates the restored database to the live release and deletes
those accounts from it again; if that step fails it says so, and the database must
not be used until it has succeeded. Lines older than 31 days are dropped: every
dump that old is gone. Never remove the volume (`docker compose down --volumes`).

Known limit: if the whole server is lost, deletions made after the last nightly
upload (at most about a day) cannot be replayed.

```sh
docker exec tariff-tariff-django-1 python manage.py deletion_ledger show
```

Check the data, then deploy again (Actions → Deploy → Run workflow) to start
the containers. A dump older than the current migrations may need the release
that made it: redeploy those commits first.

Container logs are rotated by Docker: 5 files of 10 MB per service.

## Account clean-up

`scripts/cleanup-accounts.sh` runs `manage.py clean_up_accounts` in the django
container once a day:

- an account never verified is deleted once it is older than 7 days;
- an account not used for 2 years gets a warning e-mail, and is deleted 30 days
  after that e-mail was sent unless it is logged into in between (using a signed
  in device counts);
- staff and superuser accounts are never touched.

While `MEMBERSHIP_ENABLED` is off it deletes and sends nothing, and forgets the
warnings already sent, so that everyone gets a full 30 days after it is on
again. The warnings need outgoing e-mail, like sign-up.

Set it up once, after the release with `clean_up_accounts` is deployed:

1. In <https://healthchecks.io>, add a check of its own (not the backup's):
   period 1 day, grace 1 hour, alerting your e-mail.
2. Put its ping URL in `~/tariff/server.env` as `ACCOUNT_CLEANUP_PING_URL`.
3. Add the line to the deploy user's crontab (`crontab -e`), after the backup so
   that the night's dump still holds what is deleted:

   ```cron
   45 2 * * * /home/<user>/tariff-infra/scripts/cleanup-accounts.sh >>/home/<user>/tariff/cleanup-accounts.log 2>&1
   ```

4. Run it once by hand with the same full path, and see the check turn green.

There is no ping if the command fails, which includes a warning that could not be
sent; the reason is in `cleanup-accounts.log`. An account whose warning was not
sent is not deleted, and is tried again the next night. An address that the mail
server always refuses keeps the check red until someone looks at it.

## Resmî Gazete suggestions

`scripts/fetch-gazette-drafts.sh` runs `manage.py fetch_gazette_drafts` in the
django container once a day. It reads the index of today's Resmî Gazete issue and
of the two days before (so a missed run is made up for), the duplicate
(mükerrer) issues included, and for each entry whose title has one of the words
gümrük, ithalat, ilave gümrük vergisi, tarife, damping, korunma önlemi (any
Turkish capitals) it opens an unpublished Yazı with the title, the date and the
link. The Yönetici finds them under "Resmî Gazete önerileri" in `/yonetim/yazilar`
and writes the body.

- A link is opened once. A suggestion that was deleted stays deleted.
- It is polite: one page per issue, 3 seconds apart, and the script does not run
  twice within 20 hours whatever cron says (`--force` for a run by hand).
- If a page no longer looks like an index, the command fails and there is no ping;
  the reason is in `fetch-gazette-drafts.log`. A day without a page (not
  published yet) is no failure, but if no page at all is found it fails.
- While `ADMIN_PANEL_ENABLED` is off it fetches nothing and succeeds, so the check
  still says that cron runs.

Set it up once, after the release with `fetch_gazette_drafts` is deployed:

1. In <https://healthchecks.io>, add a check of its own: period 1 day, grace
   2 hours, alerting your e-mail.
2. Put its ping URL in `~/tariff/server.env` as `GAZETTE_PING_URL`.
3. Add the line to the deploy user's crontab (`crontab -e`):

   ```cron
   37 6 * * * /home/<user>/tariff-infra/scripts/fetch-gazette-drafts.sh >>/home/<user>/tariff/fetch-gazette-drafts.log 2>&1
   ```

4. Run it once by hand with the same full path (add `--force` if it already ran
   today), and see the check turn green.

## BTB sync

`scripts/sync-btb.sh` runs `manage.py sync_btb` in the django container once a
day. It walks the list of BTBs that the Ticaret Bakanlığı publishes, stores the
new and the changed ones (a detail page is read only for those) and hides the ones
that have gone: a BTB missing from two complete walks stops being shown, and comes
back if it returns. It does **not** depend on `BTB_ENABLED`: the data is loaded
before the switch is turned on.

- It is polite: at least 3 seconds between requests, so a whole walk takes
  hours. The script holds a lock (`~/tariff/sync-btb.lock`), so a run that finds
  another going does nothing, and it does not run twice within 20 hours whatever
  cron says (`--force` for a run by hand). A skipped run does not ping.
- Output is a line such as `Pages: 40, New: 12, Changed: 1, Hidden: 0, Failed
  details: 0`, after a line with the time. Details that could not be read are
  counted in `Failed details` and tried again the next night.
- The exit status is non-zero when the run failed (a page that is not recognised
  any more, robots.txt that forbids it, a network error). Then there is no ping;
  the reason is in `sync-btb.log` (the command prints only the kind of error) and
  in Sentry.
- A run that ends **incomplete** on purpose is not a failure: `--max-pages` exits 0,
  hides nothing and counts no missed walk. A walk with under half the rows of the
  last complete one (an unreasonable walk) is also written as incomplete and hides
  nothing, but it counts as a **failure**: the command exits non-zero, there is no
  ping, and Sentry gets a warning. Look at the `SyncRun` rows (below) when in
  doubt.
- Options for a run by hand: `--dry-run` reads and reports and writes nothing (not
  even a `SyncRun`), and `--max-pages N` reads only the first N list pages.
  Options go through the script (`./scripts/sync-btb.sh --max-pages 3`); a run
  with options leaves no stamp and does not ping, so it neither holds back
  tonight's run nor stands for it.

**First fill.** `./scripts/btb-golive-setup.sh` walks through this and the rest
of the go-live (tariff-infra#144) from your own machine: it says what to run on
the server, records the numbers, and can post them to the issue. The steps
below are what it covers. Do it by hand, and carefully, before the nightly line
is added, and with `BTB_ENABLED` still off. Try a few pages first and look at the numbers
and at Sentry, then increase:

```sh
./scripts/sync-btb.sh --dry-run --max-pages 2
./scripts/sync-btb.sh --max-pages 5
```

A run with `--max-pages` is never complete, so it hides nothing. The first plain
run (`./scripts/sync-btb.sh`) reads the whole list; start it where it can run for
hours, for example in `tmux`, and do not stop it halfway (what it stored stays, but
nothing is hidden).

**How to tell it is working.** Cron's silence is the alarm: the ping check goes
late when the command fails or does not run. Failures also reach Sentry, as does
a warning when there has been no complete walk for more than 3 days (or, when
there has never been one, when the oldest `SyncRun` is more than 3 days old, so a
sync that fails every time is not silent until its first success). Every run
leaves a `SyncRun` row, which you read in Django Admin (`/admin/`, **Btb › Sync
runs**; read only, newest first): its outcome (ok, incomplete or failed), whether it
was complete, the counts and, on the detail page, the kind of error. That answers
"was there a complete walk?" without a shell. As a fallback, `manage.py shell` in
the django container reaches the same rows (`apps.btb.models.SyncRun`).

Set it up once, after the release with `sync_btb` is deployed and the first fill
is done:

1. In <https://healthchecks.io>, add a check of its own: period 1 day, grace
   4 hours, alerting your e-mail.
2. Put its ping URL in `~/tariff/server.env` as `BTB_PING_URL`.
3. Add the line to the deploy user's crontab (`crontab -e`). It runs at 03:40
   Istanbul time (UTC+3 all year), which is 00:40 on a server whose clock is UTC;
   check with `timedatectl` and write the hour of the server's clock:

   ```cron
   40 0 * * * /home/<user>/tariff-infra/scripts/sync-btb.sh >>/home/<user>/tariff/sync-btb.log 2>&1
   ```

4. Run it once by hand with the same full path (add `--force` if it already ran
   today), and see the check turn green.

Turn `BTB_ENABLED` on only when a complete run has finished and the numbers look
right (it applies on the next deploy).

## Loading tariff data

For the yearly import, follow [yearly-tariff.md](yearly-tariff.md), which uses
the panel. `scripts/golive-setup.sh`, written for the first go-live, is the SSH
fallback: it walks through upload, dry runs, imports, a restore rehearsal,
publish and a check of the live site from your laptop. It does not load
`items.csv`, and its notes on the tree are about 2026. The commands below are what
it runs.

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

### From the panel

With `ADMIN_PANEL_ENABLED` on, a Yönetici does the same in Yönetim → Tarife
işlemleri (ADR 0002), without SSH: upload the files, try (a dry run: nothing is
written), read the report, import into the draft. Importing is offered only after
a successful try of the same upload, kind and year; tree first, then rates.
Kalem bilgileri (`items.csv`) are imported after the tree. Publishing, and going
back to an earlier year, ask for the year and a fresh authenticator code. The
commands above keep working and run the same code.

- The files are on the `tariff-sources` volume (`/app/sources` in `tariff-django`
  and `tariff-worker`). Nothing serves it, and nothing reads a file back. The
  last 5 uploads are kept; delete them in the panel when done. The volume is not
  backed up: the yearly files are yours.
- Per file at most 16 MB (tree), 10 MB (rates), 1 MB (groups); Caddy cuts a
  request at 32 MB. The 2026 files are 4.1 MB and 3.9 MB, and the worker (512 MB)
  needs about 150 MB over idle to read the rates, so raise the rates limit only
  together with the worker's.
- Before a real import the worker takes `pg_dump --format custom` into
  `/app/sources/dumps` (the last 5 are kept) and writes nothing if that fails.
  To go back: `docker cp tariff-tariff-worker-1:/app/sources/dumps/<file>
  ~/restore.dump`, then `scripts/restore.sh` as under Restoring. The nightly and
  pre-migration dumps are the ones that are backed up.
- One tariff job at a time. A job that was queued when Redis restarted shows
  "Sırada" until it is cancelled in the panel, or for 35 minutes. A deploy kills a
  running job after 10 seconds, and it shows as failed: do not deploy during an
  import. Real runs take seconds to a minute; the task's limits are 10 and 12
  minutes.

## Rehearsing a deploy

On a development machine, after committing:

```sh
./scripts/rehearse-deploy.sh <back_tag> <front_tag>
```

It runs `deploy.sh` against a stand-in Caddy, with a fake `curl`, so the real
HTTP check is only exercised on the server.
