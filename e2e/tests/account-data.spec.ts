// Downloading one's data and deleting the Hesap (#70). The account is made on the
// server: sign-up is limited to 5 an hour, and the other specs need those.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { chooseFromAccountMenu, header } from "./helpers/account";

const password = "uzun-ve-ozgun-parola-42";
const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const gtip = "010121000000";

function django(...command: string[]) {
	return execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			...command,
		]),
		{ encoding: "utf8" },
	);
}

/** A verified Hesap with a Favori; returns its number. */
function makeMember(email: string) {
	const code =
		"from allauth.account.models import EmailAddress\n" +
		"from django.contrib.auth import get_user_model\n" +
		"from apps.me.models import Favorite\n" +
		`user = get_user_model().objects.create_user("${email}", "${email}", "${password}")\n` +
		`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)\n` +
		`Favorite.objects.create(member=user, code="${gtip}", name="At")\n` +
		"print(user.pk)";
	return django("shell", "-c", code).trim().split("\n").at(-1) as string;
}

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("a Üye downloads their data, then deletes the Hesap", async ({
	page,
	request,
}) => {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		if (message.text().startsWith("Failed to load resource")) return;
		problems.push(message.text());
	});
	const email = `veri-${Date.now()}@example.com`;
	const number = makeMember(email);
	const main = page.getByRole("main");
	const token = () =>
		page.evaluate(() => localStorage.getItem("tariff.session"));

	await page.goto("/giris", { waitUntil: "networkidle" });
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola", { exact: true }).fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await chooseFromAccountMenu(page, "Hesap");
	const data = main.getByRole("region", { name: "Verilerim" });
	const removal = main.getByRole("region", { name: "Hesabı silme" });
	// The profile's forms are one tab each.
	const openTab = (name: string) => main.getByRole("tab", { name }).click();
	await openTab("Hesabı sil");
	await expect(removal).toContainText("geri alınamaz");
	await expectAccessible(page);

	await openTab("Verilerim");
	await data.getByLabel("Mevcut parola").fill("yanlis-parola-123");
	await data.getByRole("button", { name: "Verilerimi indir" }).click();
	await expect(data.getByRole("alert")).toHaveText("Parola hatalı.");

	await data.getByLabel("Mevcut parola").fill(password);
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		data.getByRole("button", { name: "Verilerimi indir" }).click(),
	]);
	expect(download.suggestedFilename()).toBe("gtip-tarife-verilerim.json");
	const exported = JSON.parse(await readFile(await download.path(), "utf8"));
	expect(exported.email).toBe(email);
	expect(
		exported.favorites.map((record: { code: string }) => record.code),
	).toEqual([gtip]);

	const open = (await token()) as string;
	await openTab("Hesabı sil");
	await removal.getByLabel("Mevcut parola").fill(password);
	await removal.getByRole("button", { name: "Hesabımı sil" }).click();
	await expect(main).toContainText("Hesabınız silindi.");
	await expect(
		header(page).getByRole("link", { name: "Giriş yap" }),
	).toBeVisible();
	expect(await token()).toBeNull();

	const session = await request.get("/api/auth/app/v1/auth/session", {
		headers: { "X-Session-Token": open },
	});
	expect(session.status()).not.toBe(200);
	const login = await request.post("/api/auth/app/v1/auth/login", {
		data: { email, password },
	});
	expect(login.status()).toBe(400);
	// Written where a restore finds it, without the address.
	const ledger = django("deletion_ledger", "show");
	expect(ledger).toMatch(new RegExp(`^${number} `, "m"));
	expect(ledger).not.toContain("@");
	expect(problems).toEqual([]);
});
