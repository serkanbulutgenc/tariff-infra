// Listeler (#67). The accounts are made on the server: sign-up is limited to 5 an
// hour, and the other specs need those.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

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

/** A Hesap whose e-mail is already verified. */
function makeMember(email: string) {
	shell(
		"from allauth.account.models import EmailAddress\n" +
			"from django.contrib.auth import get_user_model\n" +
			`user = get_user_model().objects.create_user(username="${email}", email="${email}", password="${password}")\n` +
			`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)`,
	);
}

/** An entry whose Kod no edition has, as a new year can leave behind. */
function keepVanishedCode(email: string) {
	shell(
		"from apps.me.models import CodeList, ListEntry\n" +
			`code_list = CodeList.objects.get(member__email="${email}", name="İthalat")\n` +
			"ListEntry.objects.create(code_list=code_list, code='999999999999', " +
			"name='Kalkan eşya:', position=code_list.entries.count())",
	);
}

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("the server renders nothing of Listeler on a tariff page", async ({
	request,
}) => {
	for (const path of [`/tarife/${gtip}`, "/tarife/0101", "/"]) {
		const html = await (await request.get(path)).text();
		expect(html, path).not.toContain("Listeye ekle");
		expect(html, path).not.toContain("Listeler");
	}
	const response = await request.get("/api/v1/me/lists/");
	expect(response.status()).toBe(401);
	expect((await response.json()).code).toBe("not_authenticated");
	expect(response.headers()["cache-control"]).toBe("private, no-store");
});

test("a visitor is invited; a Üye keeps Listeler", async ({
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
	const stamp = Date.now();
	const email = `liste-${stamp}@example.com`;
	const otherEmail = `liste-baska-${stamp}@example.com`;
	makeMember(email);
	makeMember(otherEmail);
	const account = page.getByRole("navigation", { name: "Hesap" });
	const main = page.getByRole("main");

	await page.goto("/listeler", { waitUntil: "networkidle" });
	await expect(main).toContainText("Liste oluşturmak için hesap gerekir.");
	await expectAccessible(page);
	await main.getByRole("link", { name: "Giriş yap" }).click();
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await expect(account).toContainText(email);

	await account.getByRole("link", { name: "Listeler" }).click();
	await expect(main).toContainText("Henüz Listeniz yok.");
	for (const name of ["Numune", "İthalat"]) {
		await main.getByLabel("Yeni Liste adı").fill(name);
		await main.getByRole("button", { name: "Oluştur" }).click();
		await expect(main.getByRole("link", { name })).toBeVisible();
	}

	for (const code of ["0101", gtip]) {
		await page.goto(`/tarife/${code}`, { waitUntil: "networkidle" });
		await main.getByRole("button", { name: "Listeye ekle" }).click();
		await main.getByRole("button", { name: "İthalat" }).click();
		await expect(main).toContainText("İthalat: Listeye eklendi.");
	}
	await expectAccessible(page);

	keepVanishedCode(email);
	await account.getByRole("link", { name: "Listeler" }).click();
	await expect(main).toContainText("1 kayıtlı kodunuz yeni cetvelde yok");
	await main.getByRole("link", { name: "İthalat" }).click();
	const rows = main
		.getByRole("list", { name: "İthalat" })
		.getByRole("listitem");
	// In the order they were added.
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toContainText("01.01");
	await expect(rows.nth(1)).toContainText("0101.21.00.00.00");
	await expect(rows.nth(2)).toContainText("Bu kod 2026 Cetvelinde yok.");
	await expect(main).toContainText("1 kayıtlı kodunuz yeni cetvelde yok");
	await expect(
		rows.nth(0).getByRole("button", { name: "yukarı taşı" }),
	).toBeDisabled();

	await rows.nth(1).getByRole("button", { name: "yukarı taşı" }).click();
	await expect(rows.nth(0)).toContainText("0101.21.00.00.00");
	await rows.nth(0).getByLabel("için not").fill("ilk parti");
	await rows.nth(0).getByRole("button", { name: "Notu kaydet" }).click();
	await page.reload({ waitUntil: "networkidle" });
	await expect(rows.nth(0)).toContainText("0101.21.00.00.00");
	await expect(rows.nth(0).getByLabel("için not")).toHaveValue("ilk parti");
	await expectAccessible(page);

	// Another Üye cannot reach this list.
	const listId = new URL(page.url()).searchParams.get("liste");
	const login = await request.post("/api/auth/app/v1/auth/login", {
		data: { email: otherEmail, password },
	});
	const headers = {
		"X-Session-Token": (await login.json()).meta.session_token,
	};
	const theirs = `/api/v1/me/lists/${listId}/`;
	for (const response of [
		await request.get(`${theirs}entries/`, { headers }),
		await request.patch(theirs, { headers, data: { name: "x" } }),
		await request.put(`${theirs}entries/01/`, { headers }),
		await request.delete(`${theirs}entries/${gtip}/`, { headers }),
		await request.delete(theirs, { headers }),
	]) {
		expect(response.status()).toBe(404);
		expect((await response.json()).code).toBe("list_not_found");
	}

	await rows.nth(2).getByRole("button", { name: "Listeden çıkar" }).click();
	await expect(rows).toHaveCount(2);
	await expect(main).not.toContainText("yeni cetvelde yok");

	await main.getByLabel("Liste adı").fill("İhracat");
	await main.getByRole("button", { name: "Yeniden adlandır" }).click();
	await expect(main.getByRole("heading", { level: 2 })).toHaveText("İhracat");
	await main.getByRole("button", { name: "Listeyi sil" }).click();
	await main.getByRole("button", { name: "Evet, sil" }).click();
	await expect(main.getByRole("link", { name: "Numune" })).toBeVisible();
	await expect(main.getByRole("link", { name: "İhracat" })).toHaveCount(0);

	await account.getByRole("button", { name: "Çıkış yap" }).click();
	await expect(main).toContainText("Liste oluşturmak için hesap gerekir.");

	expect(problems).toEqual([]);
});
