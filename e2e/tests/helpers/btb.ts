// BTBs written straight into the database: the Kod pages read only what the sync
// stored, and the sync itself (it reads GTB) is not run by the tests.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const composeFile = fileURLToPath(
	new URL("../../../compose.local.yml", import.meta.url),
);

export type BtbSeed = {
	/** Every seeded number starts with "E2E", which `seedBtbs` clears first. */
	no: string;
	/** The codes it cites, by digits. */
	codes: string[];
	/** YYYY-MM-DD */
	validityStart: string;
	description: string;
	rationale?: string;
};

const script = (seeds: BtbSeed[]) =>
	[
		"import datetime, json",
		"from django.utils import timezone",
		"from apps.btb.models import Btb, BtbCode, SyncRun",
		// Earlier runs on a kept stack must not add to the counts.
		"Btb.objects.filter(no__startswith='E2E').delete()",
		`for s in json.loads(${JSON.stringify(JSON.stringify(seeds))}):`,
		"    btb = Btb.objects.create(no=s['no'], description=s['description'], rationale=s.get('rationale', ''), validity_start=datetime.date.fromisoformat(s['validityStart']))",
		"    for code in s['codes']:",
		"        BtbCode.objects.create(btb=btb, code=code)",
		// The page shows when the last complete walk ended.
		"SyncRun.objects.create(outcome='ok', complete=True, finished_at=timezone.now())",
	].join("\n");

export function seedBtbs(seeds: BtbSeed[]) {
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
