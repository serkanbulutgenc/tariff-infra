// Yazılar in the panel (#98). The Yönetici is made on the server, code included.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const password = "uzun-ve-ozgun-parola-42";

/** A staff Hesap with an authenticator app; returns its current code. */
function createYonetici(email: string) {
	const script =
		"import time\n" +
		"from allauth.account.models import EmailAddress\n" +
		"from allauth.mfa.totp.internal import auth\n" +
		"from django.contrib.auth import get_user_model\n" +
		`user = get_user_model().objects.create_user("${email}", "${email}", "${password}", is_staff=True)\n` +
		`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)\n` +
		"secret = auth.generate_totp_secret()\n" +
		"auth.TOTP.activate(user, secret)\n" +
		'print("code=" + auth.format_hotp_value(auth.hotp_value(secret, int(time.time()) // 30)))';
	const output = execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			script,
		]),
		{ encoding: "utf8" },
	);
	const code = /code=(\d{6})/.exec(output)?.[1];
	if (!code) throw new Error(`no code in: ${output}`);
	return code;
}

async function logIn(page: Page, email: string) {
	const code = createYonetici(email);
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await main.getByLabel("Doğrulama kodu").fill(code);
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expect(page.getByRole("navigation", { name: "Hesap" })).toContainText(
		email,
	);
}

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("a Yönetici writes, publishes, updates, unpublishes and deletes a Yazı", async ({
	page,
}) => {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		if (message.text().startsWith("Failed to load resource")) return;
		problems.push(message.text());
	});
	const stamp = Date.now();
	const title = `Işık Kararı ${stamp}`;
	await logIn(page, `yazar-${stamp}@example.com`);

	await page.goto("/yonetim", { waitUntil: "networkidle" });
	await page
		.getByRole("navigation", { name: "Yönetim" })
		.getByRole("link", { name: "Yazılar" })
		.click();
	await page.getByLabel("Yeni Yazı'nın başlığı").fill(title);
	await page.getByRole("button", { name: "Yazı oluştur" }).click();

	const main = page.getByRole("main");
	const slug = main.getByLabel("Adres (slug)");
	const body = main.getByLabel("Metin");
	const state = main.getByRole("status");
	await expect(slug).toHaveValue(`isik-karari-${stamp}`);

	// Saved as it is written.
	await body.fill("İlk metin");
	await expect(state).toHaveText("Kaydedildi");
	await main
		.getByRole("textbox", { name: "Bağlı Kodlar" })
		.fill("0101.21.00.00.00");
	await main.getByRole("button", { name: "Kod ekle" }).click();
	await expect(main.getByRole("listitem")).toContainText("0101.21.00.00.00");
	await expect(state).toHaveText("Kaydedildi");
	await page.reload({ waitUntil: "networkidle" });
	await expect(body).toHaveValue("İlk metin");
	await expect(main.getByRole("listitem")).toContainText("0101.21.00.00.00");
	await expectAccessible(page);

	await main.getByRole("button", { name: "Yayınla" }).click();
	await expect(main.getByText("Yayında", { exact: true })).toBeVisible();
	await expect(slug).not.toBeEditable();

	// What is typed now waits for "Güncelle", over a reload too.
	const pending = main.getByText("Güncellenmemiş değişiklik");
	const update = main.getByRole("button", { name: "Güncelle", exact: true });
	await body.fill("İkinci metin");
	await expect(state).toHaveText("Kaydedildi");
	await page.reload({ waitUntil: "networkidle" });
	await expect(body).toHaveValue("İkinci metin");
	await expect(pending).toBeVisible();
	await update.click();
	await expect(pending).toHaveCount(0);
	await expect(update).toBeDisabled();

	await main.getByRole("button", { name: "Yayından kaldır" }).click();
	await expect(main.getByText("Yayında değil")).toBeVisible();

	// Left before the timer: saved all the same.
	await body.fill("Üçüncü metin");
	await main.getByRole("link", { name: "Yazılara dön" }).click();
	const row = main.getByRole("row", { name: new RegExp(title) });
	await expect(row).toContainText("Yayında değil");
	await expectAccessible(page);
	await row.getByRole("link", { name: title }).click();
	await expect(body).toHaveValue("Üçüncü metin");

	const dialog = page.getByRole("alertdialog");
	await main.getByRole("button", { name: "Sil", exact: true }).click();
	await expectAccessible(page);
	await dialog.getByRole("button", { name: "Vazgeç" }).click();
	await expect(body).toHaveValue("Üçüncü metin");
	await main.getByRole("button", { name: "Sil", exact: true }).click();
	await dialog.getByRole("button", { name: "Kalıcı olarak sil" }).click();
	await expect(page).toHaveURL(/\/yonetim\/yazilar\/?$/);
	await expect(main.getByRole("link", { name: title })).toHaveCount(0);

	expect(problems).toEqual([]);
});
