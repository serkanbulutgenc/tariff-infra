// The Yönetici (#97). The Hesaps are made on the server: sign-up is limited.
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const password = "uzun-ve-ozgun-parola-42";
const session = "/api/v1/yonetim/oturum/";
const totpEndpoint = "/api/auth/app/v1/account/authenticators/totp";

/** A Hesap with a verified address. */
function createHesap(email: string, staff: boolean) {
	execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			"from allauth.account.models import EmailAddress\n" +
				"from django.contrib.auth import get_user_model\n" +
				`user = get_user_model().objects.create_user("${email}", "${email}", "${password}", is_staff=${staff ? "True" : "False"})\n` +
				`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)`,
		]),
		{ stdio: "inherit" },
	);
}

/**
 * The authenticator app (RFC 6238). `ahead` gives the next step's code: the
 * server takes a code once, and allows one step either way.
 */
function totp(key: string, ahead = 0) {
	const bits = [...key]
		.map((letter) =>
			"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
				.indexOf(letter)
				.toString(2)
				.padStart(5, "0"),
		)
		.join("");
	const secret = Buffer.from(
		(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
	);
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
	const digest = createHmac("sha1", secret).update(counter).digest();
	const offset = digest[digest.length - 1] & 0x0f;
	const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
	return String(value).padStart(6, "0");
}

/** Console and page errors that are not just an expected 4xx answer. */
function watch(page: Page) {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		if (message.text().startsWith("Failed to load resource")) return;
		problems.push(message.text());
	});
	return problems;
}

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

async function logIn(page: Page, email: string) {
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
}

const token = (page: Page) =>
	page.evaluate(() => localStorage.getItem("tariff.session") ?? "");

async function expectNoPanel(page: Page) {
	for (const path of ["/yonetim", "/yonetim/kurulum"]) {
		await page.goto(path, { waitUntil: "networkidle" });
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Sayfa bulunamadı",
		);
		await expect(page.getByRole("navigation", { name: "Yönetim" })).toHaveCount(
			0,
		);
		await expect(page.getByLabel("Parola")).toHaveCount(0);
	}
}

async function adminLogIn(page: Page, email: string, code: string) {
	await page.goto("/admin/login/?next=/admin/");
	await page.locator('input[name="username"]').fill(email);
	await page.locator('input[name="password"]').fill(password);
	await page.locator('input[name="code"]').fill(code);
	await page.locator('input[type="submit"]').click();
}

test("the server renders nothing of the panel", async ({ request }) => {
	const response = await request.get("/yonetim");
	const html = await response.text();

	expect(html).toContain('<meta name="robots" content="noindex"');
	expect(html).not.toContain("Genel bakış");
	expect((await request.get(session)).status()).toBe(404);
});

test("a Üye sees nothing of the panel", async ({ page, request }) => {
	const email = `uye-panel-${Date.now()}@example.com`;
	createHesap(email, false);
	await expectNoPanel(page);

	await logIn(page, email);
	await expect(page.getByRole("navigation", { name: "Hesap" })).toContainText(
		email,
	);
	// No code is asked of a Üye, and none can be set up.
	await expectNoPanel(page);
	const headers = { "X-Session-Token": await token(page) };
	for (const path of [session, totpEndpoint]) {
		expect((await request.get(path, { headers })).status(), path).toBe(404);
	}
	await adminLogIn(page, email, "123456");
	await expect(page.locator(".errornote")).toBeVisible();
});

test("a staff Hesap gets in only with the authenticator code", async ({
	page,
	request,
}) => {
	const problems = watch(page);
	const email = `yonetici-${Date.now()}@example.com`;
	createHesap(email, true);
	const main = page.getByRole("main");
	const account = page.getByRole("navigation", { name: "Hesap" });
	const panel = page.getByRole("navigation", { name: "Yönetim" });
	const status = async () =>
		(
			await request.get(session, {
				headers: { "X-Session-Token": await token(page) },
			})
		).status();

	await logIn(page, email);
	await expect(account).toContainText(email);
	expect(await status()).toBe(404);
	await page.goto("/yonetim", { waitUntil: "networkidle" });
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Sayfa bulunamadı",
	);

	await page.goto("/yonetim/kurulum", { waitUntil: "networkidle" });
	await expect(main.getByRole("img")).toBeVisible();
	await expectAccessible(page);
	const key = await page.locator('[data-slot="totp-key"]').innerText();
	await main.getByLabel("Parola").fill(password);
	await main.getByLabel("Doğrulama kodu").fill(totp(key));
	await main.getByRole("button", { name: "Kur" }).click();
	await expect(main).toContainText("yeniden giriş yapın");

	await logIn(page, email);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Doğrulayıcı uygulama",
	);
	expect(await status()).toBe(404);
	await expectAccessible(page);
	await main.getByLabel("Doğrulama kodu").fill(totp(key));
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expect(account).toContainText(email);
	expect(await status()).toBe(200);

	await page.goto("/yonetim", { waitUntil: "networkidle" });
	await expect(panel.getByRole("link", { name: "Genel bakış" })).toBeVisible();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Genel bakış",
	);
	await expect(account).toHaveCount(0);
	await expectAccessible(page);
	// On a phone the Sidebar is behind a button.
	await page.setViewportSize({ width: 390, height: 800 });
	await expect(panel).toBeHidden();
	await page.getByRole("button", { name: "Menüyü aç ya da kapat" }).click();
	await expect(panel).toBeVisible();
	await page.keyboard.press("Escape");

	// Django admin: not without the code, and in with it.
	await adminLogIn(page, email, "000000");
	await expect(page.locator(".errornote")).toBeVisible();
	await adminLogIn(page, email, totp(key, 1));
	await expect(page).toHaveURL(/\/admin\/$/);
	await expect(page.locator("#content-main")).toBeVisible();

	expect(problems).toEqual([]);
});
