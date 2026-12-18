import AxeBuilder from "@axe-core/playwright";
import {
	type APIRequestContext,
	expect,
	type Page,
	test,
} from "@playwright/test";

const mail = `http://localhost:${process.env.MAIL_PORT ?? 8025}/api/v1`;
const password = "uzun-ve-ozgun-parola-42";

/** The code in the newest mail to this address. */
async function codeFor(request: APIRequestContext, email: string) {
	let code = "";
	await expect
		.poll(async () => {
			const found = await request.get(`${mail}/search`, {
				params: { query: `to:"${email}"` },
			});
			const [newest] = (await found.json()).messages;
			if (!newest) return "";
			const message = await request.get(`${mail}/message/${newest.ID}`);
			code = (await message.json()).Text.match(/\b\d{6}\b/)?.[0] ?? "";
			return code;
		})
		.toMatch(/^\d{6}$/);
	return code;
}

const token = (page: Page) =>
	page.evaluate(() => localStorage.getItem("tariff.session"));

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

test("sign-up, code, logout and login", async ({ page, request }) => {
	const problems = watch(page);
	const email = `uye-${Date.now()}@example.com`;
	const account = page.getByRole("navigation", { name: "Hesap" });
	const main = page.getByRole("main");

	await page.goto("/", { waitUntil: "networkidle" });
	await account.getByRole("link", { name: "Kayıt ol" }).click();
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Kayıt ol" }).click();

	// The code is entered on the same screen.
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"E-posta doğrulama",
	);
	await expect(page).toHaveURL(/\/kayit$/);
	await expectAccessible(page);
	const code = await codeFor(request, email);
	const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
	await main.getByLabel("Doğrulama kodu").fill(wrong);
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expect(main.getByRole("alert")).toHaveText("Kod hatalı.");
	await main.getByLabel("Doğrulama kodu").fill(code);
	await main.getByRole("button", { name: "Doğrula" }).click();

	await expect(account).toContainText(email);
	const first = await token(page);
	expect(first).toBeTruthy();
	await page.reload({ waitUntil: "networkidle" });
	await expect(account).toContainText(email);

	await account.getByRole("button", { name: "Çıkış yap" }).click();
	await expect(account.getByRole("link", { name: "Giriş yap" })).toBeVisible();
	expect(await token(page)).toBeNull();
	// The server forgot the Oturum, not only the browser.
	const after = await request.get("/api/auth/app/v1/auth/session", {
		headers: { "X-Session-Token": first as string },
	});
	expect(after.status()).toBe(410);

	await account.getByRole("link", { name: "Giriş yap" }).click();
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill("yanlis-parola-123");
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await expect(main.getByRole("alert")).toHaveText("E-posta veya parola hatalı.");
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await expect(account).toContainText(email);
	await account.getByRole("button", { name: "Çıkış yap" }).click();
	await expect(account.getByRole("link", { name: "Kayıt ol" })).toBeVisible();

	expect(problems).toEqual([]);
});

test("the server renders the same header for everyone", async ({ request }) => {
	const html = await (await request.get("/")).text();

	expect(html).not.toContain("Çıkış yap");
	expect(html).not.toContain('href="/giris"');
});

test("pages run no script but their own", async ({ page }) => {
	const problems = watch(page);
	await page.addInitScript(() => {
		document.addEventListener("securitypolicyviolation", (event) => {
			console.error(`CSP: ${event.violatedDirective} ${event.blockedURI}`);
		});
	});

	for (const path of [
		"/",
		"/tarife/090210000000?cif=1000",
		"/ara?q=at",
		"/hakkinda",
		"/kayit",
		"/gizlilik",
		"/tarife/999999",
	]) {
		const response = await page.goto(path, { waitUntil: "networkidle" });
		const policy = response?.headers()["content-security-policy"];
		expect(policy, path).toMatch(/script-src 'self' 'nonce-[0-9a-f]{32}';/);
	}

	// The 404 page itself is logged by the browser as a failed load only.
	expect(problems).toEqual([]);
});
