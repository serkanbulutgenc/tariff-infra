// Saved Kods when a new Cetvel Sürümü is published (#69). Publishing changes what
// every spec reads, so this one runs last and alone, and publishes 2026 again.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import {
	expect,
	type Locator,
	type Page,
	type Request,
	test,
} from "@playwright/test";

const password = "uzun-ve-ozgun-parola-42";
const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const gtip = "010121000000";

function shell(code: string) {
	execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			code,
		]),
		{ stdio: "inherit" },
	);
}

/** A Hesap whose e-mail is already verified: sign-up is limited to 5 an hour. */
function makeMember(email: string) {
	shell(
		"from allauth.account.models import EmailAddress\n" +
			"from django.contrib.auth import get_user_model\n" +
			`user = get_user_model().objects.create_user("${email}", "${email}", "${password}")\n` +
			`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)`,
	);
}

/** The synthetic package as 2027's: 0101 renamed, the horse GTİP gone. */
const publishNextYear = `
import json, shutil, tempfile
from pathlib import Path
from django.core.management import call_command
from apps.tariff.models import Edition

# A kept stack has it already, and a published edition is read-only.
if not Edition.objects.filter(year=2027, published_at__isnull=False).exists():
    data, out = Path("/data"), Path(tempfile.mkdtemp())
    document = json.loads((data / "tree.json").read_text(encoding="utf-8-sig"))

    def change(rows):
        rows[:] = [row for row in rows if row["data"]["code"] != "${gtip}"]
        for row in rows:
            if row["data"]["code"] == "0101":
                row["data"]["name"] = "Atlar ve eşekler:"
            change(row.get("children", []))

    change(document["tariffs"])
    (out / "tree.json").write_text(json.dumps(document), encoding="utf-8")
    lines = (data / "rates.csv").read_text(encoding="utf-8").splitlines(keepends=True)
    kept = [line for line in lines if not line.startswith("${gtip}")]
    (out / "rates.csv").write_text("".join(kept), encoding="utf-8")
    shutil.copy(data / "groups.csv", out / "groups.csv")
    call_command("import_tariff", str(out / "tree.json"), edition=2027)
    call_command("import_rates", str(out / "rates.csv"), edition=2027)
call_command("publish_edition", 2027)
`;
import { chooseFromAccountMenu, expectSignedInAs, header } from "./helpers/account";

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test.afterAll(() => {
	test.setTimeout(120_000);
	shell(
		"from django.core.management import call_command\n" +
			'call_command("publish_edition", 2026)',
	);
});

test("saved Kods stay when the next year's edition lacks them", async ({
	page,
	request,
}) => {
	test.setTimeout(180_000);
	const email = `yeni-yil-${Date.now()}@example.com`;
	makeMember(email);

	// One of each collection, saved while 2026 is current.
	const login = await request.post("/api/auth/app/v1/auth/login", {
		data: { email, password },
	});
	const headers = {
		"X-Session-Token": (await login.json()).meta.session_token,
	};
	const list = await request.post("/api/v1/me/lists/", {
		headers,
		data: { name: "İthalat" },
	});
	const listId = (await list.json()).id;
	for (const code of ["0101", gtip]) {
		for (const path of [
			`/api/v1/me/favorites/${code}/`,
			`/api/v1/me/lists/${listId}/entries/${code}/`,
		]) {
			expect((await request.put(path, { headers })).status()).toBe(200);
		}
	}
	const recorded = await request.post("/api/v1/me/recent/", {
		headers,
		data: { codes: [gtip, "0101"] },
	});
	expect(recorded.status()).toBe(204);
	// And a Ziyaretçi's, in this browser alone.
	for (const code of ["0101", gtip]) {
		await page.goto(`/tarife/${code}`, { waitUntil: "networkidle" });
	}

	shell(publishNextYear);

	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	const account = header(page);
	const main = page.getByRole("main");
	const banner = main.getByText("1 kayıtlı kodunuz yeni cetvelde yok");
	const rows = (name: string) =>
		main.getByRole("list", { name }).getByRole("listitem");
	const expectGone = async (row: Locator) => {
		await expect(row).toContainText("Bu kod 2027 Cetvelinde yok.");
		await expect(row).toContainText("Damızlıklar");
		await expect(row.getByRole("link")).toHaveText("Adıyla ara");
		await expect(row.getByRole("link")).toHaveAttribute(
			"href",
			/^\/ara\?q=Dam/,
		);
	};
	/** The vanished Kod faded, the other still there, one banner. */
	const expectPage = async (
		name: string,
		gone: number,
		kept = "Atlar ve eşekler:",
	) => {
		await expect(rows(name)).toHaveCount(2);
		await expect(banner).toHaveCount(1);
		await expectGone(rows(name).nth(gone));
		await expect(rows(name).nth(1 - gone)).toContainText(kept);
		await expectAccessible(page);
	};

	// The browser's list keeps its names, and none of its Kods is sent to check it.
	const sent: string[] = [];
	const listen = (request: Request) => sent.push(request.url());
	page.on("request", listen);
	await page.goto("/son-ziyaretler", { waitUntil: "networkidle" });
	await expectPage("Son Ziyaretler", 0, "Canlı atlar, eşekler:");
	page.off("request", listen);
	expect(sent.filter((url) => /\/(nodes|me)\/(\d|recent)/.test(url))).toEqual([]);

	await page.goto("/giris", { waitUntil: "networkidle" });
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await expectSignedInAs(page, email);

	await account.getByRole("link", { name: "Favoriler" }).click();
	await expectPage("Favoriler", 0);

	await chooseFromAccountMenu(page, "Listeler");
	await expect(banner).toHaveCount(1);
	await main.getByRole("link", { name: "İthalat" }).click();
	await expectPage("İthalat", 1);

	// The vanished Kod is the Hesap's own visit: merging the browser's list at
	// login passes over a Kod the current edition lacks.
	await account.getByRole("link", { name: "Son Ziyaretler" }).click();
	await expectPage("Son Ziyaretler", 1);

	expect(problems).toEqual([]);
});
