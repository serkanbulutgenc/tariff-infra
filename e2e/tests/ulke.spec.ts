// Ülke and Menşe Grubu membership (#184): a Ziyaretçi picks a country on a GTİP
// page, and a Yönetici edits or uploads the membership in the panel. All write
// into 2026 itself, which starts and ends every test without membership.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { asVisitor, django, logIn, shell } from "./helpers/panel";
import { freshCode } from "./helpers/totp";

// DU, AB and EAGU all have a rate here.
const threeGroups = "010121000000";
// Only DU and AB have one.
const noEagu = "100111000000";

const fixture = readFileSync(
	new URL("./fixtures/members.csv", import.meta.url),
	"utf8",
);

/** Takes 2026's membership away, hand edits too: they would win over a file. */
const reset = () =>
	shell(
		"from apps.tariff import items\n" +
			"from apps.tariff.models import Edition\n" +
			"edition = Edition.objects.get(year=2026)\n" +
			"edition.memberships.all().delete()\n" +
			"edition.membership_edits.all().delete()\n" +
			'edition.corrections.filter(field="member").delete()\n' +
			"items.mark_changed(edition)",
	);

/** The fixture into 2026, by the command of the yearly steps. */
function load() {
	// /data is read-only and the file is this repository's own.
	django(["sh", "-c", "cat > /tmp/members.csv"], fixture);
	django([
		"python",
		"manage.py",
		"import_members",
		"/tmp/members.csv",
		"--edition",
		"2026",
	]);
}

const rates = (page: Page) =>
	page.getByRole("table", { name: "Gümrük Vergisi oranları" });
const picker = (page: Page) => page.getByRole("button", { name: "Ülke seçin" });
/** The names of the groups the chosen Ülke highlights, top to bottom. */
const highlighted = (page: Page) =>
	rates(page)
		.getByRole("row")
		.filter({ hasText: "Seçilen ülkeyi kapsıyor" })
		.getByRole("rowheader");

const general = /^Diğer Ülkeler/;
const eu = /^AB\/BK/;
const leastDeveloped = /^En az gelişmiş ülkeler/;

test.beforeEach(reset);
test.afterAll(reset);

test("a Ziyaretçi picks an Ülke and sees every group it is in", async ({
	page,
}) => {
	test.setTimeout(60_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	load();

	await page.goto(`/tarife/${threeGroups}`, { waitUntil: "networkidle" });
	await page.getByRole("tab", { name: "Oranlar" }).click();
	await picker(page).click();
	await page
		.getByRole("dialog")
		.getByRole("option", { name: "Malezya", exact: true })
		.click();

	await expect(page).toHaveURL(/\?ulke=MY/);
	await expect(highlighted(page)).toHaveText([eu, leastDeveloped]);
	await expect(highlighted(page).last()).toContainText("sentetik üyelik notu");
	await highlighted(page).first().getByText("Ülke listesi (2)").click();
	await expect(highlighted(page).first().getByRole("listitem")).toHaveText([
		"Almanya",
		"Malezya",
	]);

	// In no group of the GTİP: "Diğer Ülkeler".
	await page.goto(`/tarife/${threeGroups}?ulke=US`);
	await expect(highlighted(page)).toHaveText([general]);
	// The rule is per GTİP: Bangladeş is in a group, which has no rate here.
	await page.goto(`/tarife/${threeGroups}?ulke=BD`);
	await expect(highlighted(page)).toHaveText([leastDeveloped]);
	await page.goto(`/tarife/${noEagu}?ulke=BD`);
	await expect(highlighted(page)).toHaveText([general]);
	expect(problems).toEqual([]);
});

test("a Yönetici's membership edit is on the public page", async ({
	page,
	browser,
}) => {
	test.setTimeout(90_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	load();
	const secret = await logIn(page, "ulke");

	await page.goto("/yonetim/uyelikler?yil=2026&grup=AB", {
		waitUntil: "networkidle",
	});
	const main = page.getByRole("main");
	await main.getByPlaceholder("Ülke adı ya da kodu").fill("Japonya");
	await main.getByRole("option", { name: "Japonya (JP)" }).click();
	await main
		.getByRole("textbox", { name: "Japonya notu" })
		.fill("panelden eklendi");
	await main.getByRole("button", { name: "Çıkar Almanya" }).click();
	// The Geçerli Sürüm asks for a new code.
	const save = main.getByRole("button", { name: "Kaydet", exact: true });
	await expect(save).toBeDisabled();
	await main
		.getByRole("textbox", { name: "Doğrulayıcı uygulama kodu" })
		.fill(freshCode(secret));
	await save.click();
	await expect(main.getByText("Kaydedildi.")).toBeVisible();

	await asVisitor(
		browser,
		`/tarife/${threeGroups}?ulke=JP`,
		async (visitor) => {
			await expect(highlighted(visitor)).toHaveText([eu]);
			await expect(highlighted(visitor)).toContainText("panelden eklendi");
		},
	);
	await asVisitor(
		browser,
		`/tarife/${threeGroups}?ulke=DE`,
		async (visitor) => {
			await expect(highlighted(visitor)).toHaveText([general]);
		},
	);
	expect(problems).toEqual([]);
});

test("a members.csv uploaded in the panel reaches the public page", async ({
	page,
	browser,
}) => {
	test.setTimeout(150_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	const secret = await logIn(page, "ulke");

	// Without membership there is nothing to pick.
	await asVisitor(
		browser,
		`/tarife/${threeGroups}?ulke=MY`,
		async (visitor) => {
			await expect(rates(visitor)).toBeVisible();
			await expect(picker(visitor)).toHaveCount(0);
			await expect(highlighted(visitor)).toHaveCount(0);
		},
	);

	await page.goto("/yonetim/tarife", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByRole("tab", { name: "Üyelik yükleme" }).click();
	const input = main.getByLabel("Ülke üyelikleri (members.csv)");
	// An earlier run's file is offered first on a kept stack.
	const another = main.getByRole("button", { name: "Başka dosya yükle" });
	await expect(input.or(another)).toBeVisible();
	if (await another.isVisible()) await another.click();
	await input.setInputFiles({
		name: "members.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(fixture),
	});
	await main.getByRole("button", { name: "Yükle", exact: true }).click();
	await expect(main.getByText("Dosyalar yüklendi.")).toBeVisible();

	await main.getByRole("button", { name: "Dene", exact: true }).click();
	const apply = main.getByRole("button", { name: "Geçerli Sürüm'e aktar" });
	await expect(apply).toBeEnabled({ timeout: 60_000 });
	await apply.click();
	const dialog = page.getByRole("alertdialog");
	await dialog
		.getByRole("textbox", { name: "Doğrulayıcı uygulamadaki kod" })
		.fill(freshCode(secret));
	await dialog.getByRole("button", { name: "Aktar", exact: true }).click();
	await expect(
		main
			.getByRole("status", { name: "Ülke üyelikleri 2026, aktarma" })
			.getByText("Tamamlandı"),
	).toBeVisible({ timeout: 60_000 });

	await asVisitor(
		browser,
		`/tarife/${threeGroups}?ulke=MY`,
		async (visitor) => {
			await expect(picker(visitor)).toHaveCount(0);
			await expect(
				visitor.getByRole("button", { name: "Ülke Malezya" }),
			).toBeVisible();
			await expect(highlighted(visitor)).toHaveText([eu, leastDeveloped]);
		},
	);
	expect(problems).toEqual([]);
});
