// Publishing and rolling back in the panel (#109). Publishing changes what every
// spec reads, so this one runs last and alone, and leaves 2026 current.
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { expectSignedInAs } from "./helpers/account";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const password = "uzun-ve-ozgun-parola-42";
// A year of its own, so that a kept stack does not already have it published.
const year = 2100 + (Math.floor(Date.now() / 60_000) % 100);

function django(args: string[]) {
	return execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django", ...args],
		{ encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
	);
}

const shell = (code: string) => django(["python", "manage.py", "shell", "-c", code]);

/** The code of an authenticator app for a 30-second window (RFC 6238). */
function totp(secret: string, counter: number) {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
	let bits = "";
	for (const char of secret.replace(/=+$/, "").toUpperCase()) {
		bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
	}
	const key = Buffer.from(
		(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
	);
	const message = Buffer.alloc(8);
	message.writeBigUInt64BE(BigInt(counter));
	const digest = createHmac("sha1", key).update(message).digest();
	const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
	const value = digest.readUInt32BE(offset) & 0x7fffffff;
	return String(value % 1_000_000).padStart(6, "0");
}

const used = new Set<string>();

/** A code of a window next to this one that nothing has used yet. */
function freshCode(secret: string) {
	const now = Math.floor(Date.now() / 30_000);
	for (const counter of [now + 1, now - 1, now]) {
		const code = totp(secret, counter);
		if (!used.has(code)) {
			used.add(code);
			return code;
		}
	}
	throw new Error("no unused code");
}

function createYonetici(email: string) {
	const output = shell(
		"from allauth.account.models import EmailAddress\n" +
			"from allauth.mfa.totp.internal import auth\n" +
			"from django.contrib.auth import get_user_model\n" +
			`user = get_user_model().objects.create_user("${email}", "${email}", "${password}", is_staff=True)\n` +
			`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)\n` +
			"secret = auth.generate_totp_secret()\n" +
			"auth.TOTP.activate(user, secret)\n" +
			'print("secret=" + secret)',
	);
	const secret = /secret=([A-Z2-7]+)/.exec(output)?.[1];
	if (!secret) throw new Error(`no secret in: ${output}`);
	return secret;
}

async function logIn(page: Page, email: string, secret: string) {
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	// The login's code is spent: asking for it again is refused below.
	const code = totp(secret, Math.floor(Date.now() / 30_000));
	used.add(code);
	await main.getByLabel("Doğrulama kodu").fill(code);
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expectSignedInAs(page, email);
	return code;
}

test.afterAll(() => {
	test.setTimeout(120_000);
	shell(
		"from django.core.management import call_command\n" +
			'call_command("publish_edition", 2026)',
	);
});

test("a Yönetici publishes a draft and goes back to 2026, with a fresh code each time", async ({
	page,
	request,
}) => {
	test.setTimeout(240_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	const stamp = Date.now();
	const email = `yayin-${stamp}@example.com`;

	// A draft of the synthetic package, as the commands make it.
	shell(
		"from django.core.management import call_command\n" +
			`call_command("import_tariff", "/data/tree.json", edition=${year})\n` +
			`call_command("import_rates", "/data/rates.csv", edition=${year})`,
	);
	const secret = createYonetici(email);
	const loginCode = await logIn(page, email, secret);
	const edition = async () =>
		(await (await request.get("/api/v1/sections/")).json()).edition;
	expect(await edition()).toBe(2026);

	await page.goto("/yonetim/tarife", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await expect(main.getByText(`${year}: Taslak`)).toBeVisible();
	await expect(main.getByText("2026: Güncel")).toBeVisible();
	// The current edition has nothing to publish.
	await expect(
		main.getByRole("button", { name: /: 2026$/ }),
	).toHaveCount(0);

	const dialog = page.getByRole("alertdialog");
	const typeYear = (value: string) =>
		dialog.getByLabel(/Onaylamak için yılı yazın/).fill(value);
	const typeCode = (value: string) =>
		dialog.getByLabel("Doğrulayıcı uygulamadaki kod").fill(value);

	await main.getByRole("button", { name: `Yayınla: ${year}` }).click();
	await expect(dialog).toBeVisible();
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);

	// The wrong year is not accepted, and nothing starts.
	// (The code is not spent by that: the year is checked first.)
	const code = freshCode(secret);
	await typeYear("2026");
	await typeCode(code);
	await dialog.getByRole("button", { name: "Yayınla", exact: true }).click();
	await expect(
		dialog.getByText("Yazdığınız yıl bu sürümün yılıyla aynı değil."),
	).toBeVisible();

	// The code of the login is spent.
	await typeYear(String(year));
	await typeCode(loginCode);
	await dialog.getByRole("button", { name: "Yayınla", exact: true }).click();
	await expect(dialog.getByText(/Kod geçersiz ya da daha önce/)).toBeVisible();
	expect(await edition()).toBe(2026);

	// A fresh one works.
	await typeCode(code);
	await dialog.getByRole("button", { name: "Yayınla", exact: true }).click();
	await expect(dialog).toBeHidden();
	const published = main
		.getByRole("row")
		.filter({ hasText: `Yayınlama ${year}` });
	await expect(published.getByText("Tamamlandı")).toBeVisible({
		timeout: 120_000,
	});
	await expect(main.getByText(`${year}: Güncel`)).toBeVisible();
	await expect(main.getByText("2026: Yayında")).toBeVisible();
	expect(await edition()).toBe(year);

	// Back to 2026.
	await main.getByRole("button", { name: "Bu sürüme dön: 2026" }).click();
	await typeYear("2026");
	await typeCode(freshCode(secret));
	await dialog.getByRole("button", { name: "Geri dön", exact: true }).click();
	await expect(dialog).toBeHidden();
	const rolledBack = main
		.getByRole("row")
		.filter({ hasText: "Geri dönüş 2026" });
	await expect(rolledBack.getByText("Tamamlandı")).toBeVisible({
		timeout: 120_000,
	});
	await expect(main.getByText("2026: Güncel")).toBeVisible();
	await expect(main.getByText(`${year}: Yayında`)).toBeVisible();
	expect(await edition()).toBe(2026);

	// Who and when are kept, as an id: the e-mail is nowhere in the logs.
	const logs = execFileSync(
		"docker",
		["compose", "-f", composeFile, "logs", "--no-color", "worker"],
		{ encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
	);
	expect(logs).toMatch(/edition 2026 is current \(rollback\) by account \d+/);
	expect(logs).not.toContain(email);
	expect(problems).toEqual([]);
});
