// Son Ziyaretler (#68) on a browser two Üyeler share. No sign-up here: they are
// limited to 5 an hour, so the Hesaps are made on the server.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { accountMenu, chooseFromAccountMenu, expectSignedInAs, header } from "./helpers/account";

const password = "uzun-ve-ozgun-parola-42";
const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const gtip = "010121000000";

/** Verified Hesaps, as sign-up would leave them. */
function createMembers(emails: string[]) {
	execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			"from allauth.account.models import EmailAddress\n" +
				"from django.contrib.auth import get_user_model\n" +
				`for email in ${JSON.stringify(emails)}:\n` +
				`    member = get_user_model().objects.create_user(email, email, "${password}")\n` +
				"    EmailAddress.objects.create(user=member, email=email, verified=True, primary=True)",
		]),
		{ stdio: "inherit" },
	);
}

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("the server renders nothing of them, for anyone", async ({ request }) => {
	for (const path of [`/tarife/${gtip}`, "/", "/son-ziyaretler"]) {
		const html = await (await request.get(path)).text();
		expect(html, path).not.toContain("Bu liste yalnızca");
		expect(html, path).not.toContain('href="/son-ziyaretler"');
	}
	const response = await request.get("/api/v1/me/recent/");
	expect(response.status()).toBe(401);
	expect(response.headers()["cache-control"]).toBe("private, no-store");
});

test("each Üye of a shared browser gets their own, and a visitor's once", async ({
	page,
	request,
}) => {
	test.setTimeout(120_000);
	const stamp = Date.now();
	const first = `son-bir-${stamp}@example.com`;
	const second = `son-iki-${stamp}@example.com`;
	createMembers([first, second]);

	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		if (message.text().startsWith("Failed to load resource")) return;
		problems.push(message.text());
	});
	const sentToMe: string[] = [];
	page.on("request", (sent) => {
		if (sent.url().includes("/api/v1/me/recent/")) sentToMe.push(sent.method());
	});

	const account = header(page);
	const main = page.getByRole("main");
	const rows = main
		.getByRole("list", { name: "Son Ziyaretler" })
		.getByRole("listitem");
	const stored = () =>
		page.evaluate(() => localStorage.getItem("tariff.recent"));
	const open = (code: string) =>
		page.goto(`/tarife/${code}`, { waitUntil: "networkidle" });
	// A Üye's link is in the account menu, a visitor's in the header bar.
	const openList = async () => {
		if ((await accountMenu(page).count()) > 0) {
			await chooseFromAccountMenu(page, "Son Ziyaretler");
		} else {
			await account.getByRole("link", { name: "Son Ziyaretler" }).click();
		}
	};
	async function logIn(email: string) {
		await page.goto("/giris", { waitUntil: "networkidle" });
		await main.getByLabel("E-posta").fill(email);
		await main.getByLabel("Parola").fill(password);
		await main.getByRole("button", { name: "Giriş yap" }).click();
		await expectSignedInAs(page, email);
	}
	async function logOut() {
		await chooseFromAccountMenu(page, "Çıkış yap");
		await expect(account.getByRole("link", { name: "Giriş yap" })).toBeVisible();
	}

	// A visitor's list: in this browser, never sent.
	await open("01");
	await open("0101");
	await openList();
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText("01.01");
	await expectAccessible(page);
	expect(sentToMe).toEqual([]);

	// Logging in merges it, once.
	await logIn(first);
	await expect.poll(stored).toBeNull();
	await openList();
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText("01.01");

	// A visit reaches the server after a pause in the browsing.
	const posted = page.waitForResponse(
		(response) =>
			response.url().endsWith("/api/v1/me/recent/") &&
			response.request().method() === "POST",
	);
	await open(gtip);
	expect((await posted).status()).toBe(204);
	expect(await stored()).toBeNull();

	// Or as the page is left, before the pause is over.
	await open("01");
	await page.goto("/hakkinda", { waitUntil: "networkidle" });
	const token = await page.evaluate(
		() => localStorage.getItem("tariff.session") ?? "",
	);
	await expect
		.poll(async () => {
			const response = await request.get("/api/v1/me/recent/", {
				headers: { "X-Session-Token": token },
			});
			return (await response.json()).results[0].code;
		})
		.toBe("01");

	// Logged out on a Kod's page: that visit stays the Üye's.
	await open("0101");
	await logOut();
	expect(await stored()).toBeNull();
	await openList();
	await expect(main).toContainText("Henüz bir Son Ziyaretiniz yok.");

	// The next Üye gets what was browsed since, and nothing of the first's.
	await open("02");
	await logIn(second);
	await openList();
	await expect(rows).toHaveCount(1);
	await logOut();

	await logIn(first);
	await openList();
	await expect(rows).toHaveCount(3);
	await expect(main).not.toContainText("yeni cetvelde yok");
	await expectAccessible(page);
	await main
		.getByRole("button", { name: "Son Ziyaretleri temizle" })
		.click();
	await expect(main).toContainText("Henüz bir Son Ziyaretiniz yok.");
	await page.reload({ waitUntil: "networkidle" });
	await expect(main).toContainText("Henüz bir Son Ziyaretiniz yok.");

	expect(problems).toEqual([]);
});
