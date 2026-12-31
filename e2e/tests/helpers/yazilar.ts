// Yazılar written straight into the database: the public pages read only what is
// published, and the panel's own flow is tested in yazi.spec.ts.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const composeFile = fileURLToPath(
	new URL("../../../compose.local.yml", import.meta.url),
);

/**
 * live: published. updated: published and updated since. edited: published, with
 * saved changes that are not published. unpublished: was published, taken down.
 * draft: never published.
 */
export type Seed = {
	slug: string;
	title: string;
	state: "live" | "updated" | "edited" | "unpublished" | "draft";
	summary?: string;
	body?: string;
	sourceUrl?: string;
	codes?: string[];
	/** Makes it a suggestion from the Resmî Gazete of that day. */
	gazetteDate?: string;
	/** The publication time, in minutes from now; later is newer. */
	minutes?: number;
};

const script = (seeds: Seed[]) =>
	[
		"import datetime, json",
		"from django.utils import timezone",
		"from apps.yazi.models import PublishedYazi, Yazi",
		`for s in json.loads(${JSON.stringify(JSON.stringify(seeds))}):`,
		"    state = s['state']",
		"    when = timezone.now() + datetime.timedelta(minutes=s.get('minutes', 0))",
		"    copy = dict(title=s['title'], summary=s.get('summary', ''), body=s.get('body', ''), source_url=s.get('sourceUrl', ''), codes=s.get('codes', []))",
		"    working = dict(copy)",
		"    if state == 'edited':",
		"        working.update(title=s['title'] + ' TASLAK BAŞLIK', body='GİZLİ TASLAK METNİ')",
		"    yazi = Yazi.objects.create(slug=s['slug'], published_at=None if state == 'draft' else when, updated_at=when + datetime.timedelta(minutes=30) if state == 'updated' else None, gazette_date=s.get('gazetteDate'), **working)",
		"    if state in ('live', 'updated', 'edited'):",
		"        PublishedYazi.objects.create(yazi=yazi, **copy)",
	].join("\n");

export function seedYazilar(seeds: Seed[]) {
	execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			script(seeds),
		]),
		{ stdio: "inherit" },
	);
}
