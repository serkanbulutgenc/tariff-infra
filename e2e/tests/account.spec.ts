// Password change, e-mail change and password reset, and which Oturumlar each
// one ends:
// - password change: the others, not the one that changed it;
// - e-mail change: none;
// - password reset: all, and nobody is logged in by it.
import AxeBuilder from "@axe-core/playwright";
import {
	type APIRequestContext,
	type Browser,
	expect,
	type Page,
	test,
} from "@playwright/test";

const mail = `http://localhost:${process.env.MAIL_PORT ?? 8025}/api/v1`;
const first = "uzun-ve-ozgun-parola-42";
const second = "bambaska-ve-uzun-parola-7";
const third = "ucuncu-ve-uzun-parola-93";

async function mailsTo(request: APIRequestContext, email: string) {
	const found = await request.get(`${mail}/search`, {
		params: { query: `to:"${email}"` },
	});
	// Newest first.
	return (await found.json()).messages as { ID: string }[];
}

/** The text of the mail that `send` causes; older ones are not mistaken for it. */
async function mailFrom(
	request: APIRequestContext,
	email: string,
	send: () => Promise<unknown>,
) {
	const before = (await mailsTo(request, email)).length;
	await send();
	await expect
		.poll(async () => (await mailsTo(request, email)).length)
		.toBeGreaterThan(before);
	const [newest] = await mailsTo(request, email);
	const message = await request.get(`${mail}/message/${newest.ID}`);
	return (await message.json()).Text as string;
}

const codeIn = (text: string) => text.match(/\b\d{6}\b/)?.[0] as string;

const token = (page: Page) =>
	page.evaluate(() => localStorage.getItem("tariff.session"));

const account = (page: Page) => page.getByRole("navigation", { name: "Hesap" });

async function sessionStatus(request: APIRequestContext, value: string) {
	const response = await request.get("/api/auth/app/v1/auth/session", {
		headers: { "X-Session-Token": value },
	});
	return response.status();
}

async function logIn(page: Page, email: string, password: string) {
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola", { exact: true }).fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
}

/** Another device of the same person. */
async function device(browser: Browser) {
	const page = await (await browser.newContext()).newPage();
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		if (message.text().startsWith("Failed to load resource")) return;
		problems.push(message.text());
	});
	return { page, problems };
}

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("change the password, then the e-mail, then reset a forgotten one", async ({
	browser,
	request,
}) => {
	// Mail is waited for several times.
	test.setTimeout(120_000);
	const email = `hesap-${Date.now()}@example.com`;
	const newEmail = `yeni-${email}`;
	const one = await device(browser);
	const two = await device(browser);
	const main = one.page.getByRole("main");

	// One sign-up for all three: they are limited to 5 an hour.
	const signupMail = await mailFrom(request, email, async () => {
		await one.page.goto("/kayit", { waitUntil: "networkidle" });
		await main.getByLabel("E-posta").fill(email);
		await main.getByLabel("Parola").fill(first);
		await main.getByRole("button", { name: "Kayıt ol" }).click();
	});
	await main.getByLabel("Doğrulama kodu").fill(codeIn(signupMail));
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expect(account(one.page)).toContainText(email);
	await logIn(two.page, email, first);
	await expect(account(two.page)).toContainText(email);

	await test.step("password change ends the other Oturum only", async () => {
		const before = (await token(one.page)) as string;
		const other = (await token(two.page)) as string;
		await account(one.page).getByRole("link", { name: email }).click();
		const form = main.getByRole("region", { name: "Parola değiştirme" });
		await expectAccessible(one.page);
		await form.getByLabel("Mevcut parola").fill("yanlis-parola-123");
		await form.getByLabel("Yeni parola").fill(second);
		await form.getByRole("button", { name: "Parolayı değiştir" }).click();
		await expect(form.getByRole("alert")).toHaveText("Mevcut parola hatalı.");
		await form.getByLabel("Mevcut parola").fill(first);
		await form.getByRole("button", { name: "Parolayı değiştir" }).click();
		await expect(form.getByRole("status")).toContainText("Parolanız değiştirildi");

		// This one stays open, under a new token.
		const after = (await token(one.page)) as string;
		expect(after).not.toBe(before);
		expect(await sessionStatus(request, after)).toBe(200);
		expect(await sessionStatus(request, before)).not.toBe(200);
		expect(await sessionStatus(request, other)).not.toBe(200);
		await one.page.reload({ waitUntil: "networkidle" });
		await expect(account(one.page)).toContainText(email);
		await two.page.reload({ waitUntil: "networkidle" });
		await expect(
			account(two.page).getByRole("link", { name: "Giriş yap" }),
		).toBeVisible();
	});

	await test.step("e-mail change ends no Oturum", async () => {
		await logIn(two.page, email, second);
		await expect(account(two.page)).toContainText(email);
		const mine = (await token(one.page)) as string;
		const other = (await token(two.page)) as string;
		// The profile's forms are one tab each; Parola is the one shown first.
		const openEmailTab = () =>
			main.getByRole("tab", { name: "E-posta", exact: true }).click();
		await openEmailTab();
		const form = main.getByRole("region", { name: "E-posta değiştirme" });
		const login = (address: string) =>
			request.post("/api/auth/app/v1/auth/login", {
				data: { email: address, password: second },
			});

		const codeMail = await mailFrom(request, newEmail, async () => {
			await form.getByLabel("Yeni e-posta").fill(newEmail);
			await form.getByLabel("Mevcut parola").fill(second);
			await form.getByRole("button", { name: "E-postayı değiştir" }).click();
		});
		// Until the code is entered the old address is the one.
		await expect(form.getByLabel("Doğrulama kodu")).toBeVisible();
		await expectAccessible(one.page);
		expect((await login(newEmail)).status()).toBe(400);
		expect((await login(email)).status()).toBe(200);
		// A reload comes back to the code.
		await one.page.reload({ waitUntil: "networkidle" });
		// The first tab is shown again after a reload.
		await openEmailTab();
		const notice = await mailFrom(request, email, async () => {
			await form.getByLabel("Doğrulama kodu").fill(codeIn(codeMail));
			await form.getByRole("button", { name: "Doğrula" }).click();
		});

		expect(notice).toContain(newEmail);
		expect(notice).not.toMatch(/https?:/);
		await expect(form.getByRole("status")).toContainText(
			"E-posta adresiniz değiştirildi.",
		);
		await expect(account(one.page)).toContainText(newEmail);
		expect(await token(one.page)).toBe(mine);
		expect(await sessionStatus(request, mine)).toBe(200);
		expect(await sessionStatus(request, other)).toBe(200);
		await two.page.reload({ waitUntil: "networkidle" });
		await expect(account(two.page)).toContainText(newEmail);
		expect((await login(email)).status()).toBe(400);
		expect((await login(newEmail)).status()).toBe(200);
	});

	await test.step("password reset ends every Oturum, logs nobody in", async () => {
		const ended = [await token(one.page), await token(two.page)] as string[];
		const three = await device(browser);
		const page = three.page.getByRole("main");
		await three.page.goto("/giris", { waitUntil: "networkidle" });
		await page.getByRole("link", { name: "Parolamı unuttum" }).click();

		const codeMail = await mailFrom(request, newEmail, async () => {
			await page.getByLabel("E-posta").fill(newEmail);
			await page.getByRole("button", { name: "Kod gönder" }).click();
		});
		// The code is entered on the same screen.
		await expect(page.getByLabel("Doğrulama kodu")).toBeVisible();
		await expect(three.page).toHaveURL(/\/parola-sifirla$/);
		await expectAccessible(three.page);
		const code = codeIn(codeMail);
		const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
		await page.getByLabel("Doğrulama kodu").fill(wrong);
		await page.getByLabel("Yeni parola").fill(third);
		await page.getByRole("button", { name: "Parolayı değiştir" }).click();
		await expect(page.getByRole("alert")).toHaveText("Kod hatalı.");
		await page.getByLabel("Doğrulama kodu").fill(code);
		await page.getByRole("button", { name: "Parolayı değiştir" }).click();
		await expect(page).toContainText("Parolanız değiştirildi.");

		// No automatic login.
		expect(await token(three.page)).toBeNull();
		await expect(
			account(three.page).getByRole("link", { name: "Giriş yap" }),
		).toBeVisible();
		for (const value of ended) {
			expect(await sessionStatus(request, value)).not.toBe(200);
		}
		for (const other of [one, two]) {
			await other.page.reload({ waitUntil: "networkidle" });
			await expect(
				account(other.page).getByRole("link", { name: "Giriş yap" }),
			).toBeVisible();
		}
		await logIn(three.page, newEmail, third);
		await expect(account(three.page)).toContainText(newEmail);
		expect(three.problems).toEqual([]);
	});

	expect(one.problems).toEqual([]);
	expect(two.problems).toEqual([]);
});
