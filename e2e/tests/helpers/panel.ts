// What the specs that work in the panel share: Django in the stack, a signed-in
// Yönetici and a Ziyaretçi's view of the result.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "@playwright/test";
import { expectSignedInAs } from "./account";
import { totp, used } from "./totp";

const composeFile = fileURLToPath(
	new URL("../../../compose.local.yml", import.meta.url),
);
const password = "uzun-ve-ozgun-parola-42";

/** Runs a command in the Django container; `input` is its standard input. */
export function django(args: string[], input?: string) {
	return execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django", ...args],
		{ encoding: "utf8", input },
	);
}

export const shell = (script: string) =>
	django(["python", "manage.py", "shell", "-c", script]);

/** A new staff Hesap with an authenticator app, signed in; returns its secret. */
export async function logIn(page: Page, prefix: string) {
	const email = `${prefix}-${Date.now()}@example.com`;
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
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	const code = totp(secret, Math.floor(Date.now() / 30_000));
	used.add(code);
	await main.getByLabel("Doğrulama kodu").fill(code);
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expectSignedInAs(page, email);
	return secret;
}

/** What a Ziyaretçi sees: a browser of its own, so nothing is cached. */
export async function asVisitor(
	browser: Browser,
	path: string,
	check: (page: Page) => Promise<void>,
) {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(path, { waitUntil: "networkidle" });
	await check(page);
	await context.close();
}
