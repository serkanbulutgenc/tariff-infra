// Favoriler (#66). One Hesap for all of it: sign-up is limited to 5 an hour.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import {
	type APIRequestContext,
	expect,
	type Page,
	test,
} from "@playwright/test";
import { chooseFromAccountMenu, expectSignedInAs, header } from "./helpers/account";

const mail = `http://localhost:${process.env.MAIL_PORT ?? 8025}/api/v1`;
const password = "uzun-ve-ozgun-parola-42";
const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const gtip = "010121000000";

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

/** A Favori whose Kod no edition has, as a new year can leave behind. */
function keepVanishedCode(email: string) {
	execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			"from django.contrib.auth import get_user_model\n" +
				"from apps.me.models import Favorite\n" +
				`member = get_user_model().objects.get(email="${email}")\n` +
				'Favorite.objects.create(member=member, code="999999999999", name="Kalkan eşya:")',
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

test("the server renders no star, for anyone", async ({ request }) => {
	for (const path of [`/tarife/${gtip}`, "/tarife/0101", "/"]) {
		const html = await (await request.get(path)).text();
		expect(html, path).not.toContain("Favori");
	}
	const response = await request.get("/api/v1/me/favorites/");
	expect(response.status()).toBe(401);
	expect((await response.json()).code).toBe("not_authenticated");
	expect(response.headers()["cache-control"]).toBe("private, no-store");
});

test("a visitor is invited; a Üye keeps Favoriler", async ({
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
	const email = `favori-${Date.now()}@example.com`;
	const account = header(page);
	const main = page.getByRole("main");
	const add = main.getByRole("button", { name: "Favorilere ekle" });
	const added = main.getByRole("button", { name: "Favorilerde" });

	await page.goto(`/tarife/${gtip}`, { waitUntil: "networkidle" });
	await add.click();
	await expect(main).toContainText("Favori kaydetmek için hesap gerekir.");
	await expectAccessible(page);
	await main.getByRole("link", { name: "Kayıt ol" }).click();
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Kayıt ol" }).click();
	await main.getByLabel("Doğrulama kodu").fill(await codeFor(request, email));
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expectSignedInAs(page, email);

	// A GTİP and another Kodlu Düğüm.
	for (const code of ["0101", gtip]) {
		await page.goto(`/tarife/${code}`, { waitUntil: "networkidle" });
		await expect(add).toHaveAttribute("aria-pressed", "false");
		await add.click();
		await expect(added).toHaveAttribute("aria-pressed", "true");
	}
	// The star is filled again after a load.
	await page.reload({ waitUntil: "networkidle" });
	await expect(added).toHaveAttribute("aria-pressed", "true");
	await expectAccessible(page);

	keepVanishedCode(email);
	await account.getByRole("link", { name: "Favoriler" }).click();
	const rows = main
		.getByRole("list", { name: "Favoriler" })
		.getByRole("listitem");
	await expect(rows).toHaveCount(3);
	// Newest first.
	await expect(rows.nth(0)).toContainText("Bu kod 2026 Cetvelinde yok.");
	await expect(rows.nth(0)).toContainText("Kalkan eşya");
	await expect(
		rows.nth(0).getByRole("link", { name: "Adıyla ara" }),
	).toHaveAttribute("href", /^\/ara\?q=Kalkan/);
	await expect(rows.nth(1)).toContainText("0101.21.00.00.00");
	await expect(rows.nth(2)).toContainText("01.01");
	await expect(main).toContainText("1 kayıtlı kodunuz yeni cetvelde yok");
	await expectAccessible(page);

	await rows.nth(0).getByRole("button", { name: "Favorilerden çıkar" }).click();
	await expect(rows).toHaveCount(2);
	await expect(main).not.toContainText("yeni cetvelde yok");
	await rows.nth(1).getByRole("button", { name: "Favorilerden çıkar" }).click();
	await expect(rows).toHaveCount(1);
	await rows.nth(0).getByRole("link").click();
	await expect(added).toBeVisible();
	await added.click();
	await expect(add).toHaveAttribute("aria-pressed", "false");

	await account.getByRole("link", { name: "Favoriler" }).click();
	await expect(main).toContainText("Henüz Favoriniz yok.");
	await chooseFromAccountMenu(page, "Çıkış yap");
	await expect(main).toContainText("Favori kaydetmek için hesap gerekir.");

	expect(problems).toEqual([]);
});
