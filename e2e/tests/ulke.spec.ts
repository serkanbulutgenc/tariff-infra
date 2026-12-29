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
/** The picker's button: "Ülke" and then the choice, or "Ülke seçin". */
const picker = (page: Page) => page.getByRole("button", { name: /^Ülke (?!listesi)/ });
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
	// Closed at first.
	await expect(highlighted(page).first().getByRole("listitem")).toHaveCount(0);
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

/** The calculation tab's parts. */
const calculator = (page: Page) => page.locator("#hesap");
const group = (page: Page) => page.getByLabel("Menşe Grubu");
const cif = (page: Page) => page.getByLabel("CIF değeri (TL)");
const result = (page: Page) =>
	page.getByRole("region", { name: "Hesap sonucu" });
const duty = (page: Page) =>
	result(page)
		.getByRole("row")
		.filter({
			has: page.getByRole("rowheader", {
				name: "Gümrük Vergisi",
				exact: true,
			}),
		});

/** The duty's amount cell, whole: "0,00 TL" is also the end of "100,00 TL". */
const amount = (page: Page, text: string) =>
	duty(page).getByRole("cell", { name: text, exact: true });

async function pick(page: Page, name: string) {
	await picker(page).click();
	await page
		.getByRole("dialog")
		.getByRole("option", { name, exact: true })
		.click();
}

test("a Ziyaretçi calculates by Ülke", async ({ page }) => {
	test.setTimeout(60_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	load();

	await page.goto(`/tarife/${threeGroups}`, { waitUntil: "networkidle" });
	await page.getByRole("tab", { name: "Vergi hesabı" }).click();
	await expect(group(page)).toHaveCount(0);
	await expect(calculator(page)).toContainText(
		"Genel oran (Diğer Ülkeler) kullanılıyor.",
	);

	// Typed and not submitted: an Ülke change keeps it, and the tab.
	await cif(page).fill("1000");
	await pick(page, "Malezya");
	await expect(page).toHaveURL(/\?ulke=MY/);
	await expect(cif(page)).toHaveValue("1000");
	// Two groups have it: none is chosen for the visitor.
	await expect(group(page)).toHaveValue("");
	await expect(group(page).locator("option")).toHaveText([
		"Menşe Grubu seçin",
		"AB/BK",
		leastDeveloped,
		"Diğer Ülkeler (genel oran)",
	]);
	await expect(calculator(page).getByRole("status")).toContainText(
		"sentetik üyelik notu",
	);
	await group(page).selectOption("DU");
	await page.getByRole("button", { name: "Hesapla" }).click();
	await expect(amount(page, "100,00 TL")).toBeVisible();

	// One group has it: selected, and the result follows.
	await pick(page, "Almanya");
	await expect(page).not.toHaveURL(/grup=/);
	await expect(group(page)).toHaveValue("AB");
	await expect(amount(page, "0,00 TL")).toBeVisible();
	await expect(cif(page)).toHaveValue("1000");

	// The rates tab's picker drops the calculator's group too.
	await group(page).selectOption("DU");
	await page.getByRole("button", { name: "Hesapla" }).click();
	await expect(page).toHaveURL(/grup=DU/);
	await page.getByRole("tab", { name: "Oranlar" }).click();
	await pick(page, "Malezya");
	await expect(page).not.toHaveURL(/grup=/);
	await page.getByRole("tab", { name: "Vergi hesabı" }).click();
	await expect(group(page)).toHaveValue("");
	await expect(result(page)).toHaveCount(0);
	expect(problems).toEqual([]);
});

test("a shared link calculates by Ülke on the server", async ({ browser }) => {
	load();
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();

	await page.goto(`/tarife/${threeGroups}?ulke=DE&cif=1000`);
	await expect(group(page)).toHaveValue("AB");
	await expect(amount(page, "0,00 TL")).toBeVisible();

	// Its group cannot be calculated: no switch to DÜ.
	await page.goto("/tarife/010130000000?ulke=BD&cif=1000");
	await expect(calculator(page).getByRole("status")).toContainText("T1 + 5");
	await expect(group(page)).toHaveValue("");
	await expect(result(page)).toHaveCount(0);

	// A link from before the Ülke keeps its group, also when submitted again.
	await page.goto(`/tarife/${threeGroups}?grup=AB&cif=1000`);
	await expect(calculator(page)).toContainText(
		"Kullanılan Menşe Grubu: AB/BK",
	);
	await page.getByRole("button", { name: "Hesapla" }).click();
	await expect(page).toHaveURL(/grup=AB/);
	await expect(amount(page, "0,00 TL")).toBeVisible();
	await context.close();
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
			await expect(picker(visitor)).toHaveAccessibleName("Ülke Malezya");
			await expect(highlighted(visitor)).toHaveText([eu, leastDeveloped]);
		},
	);
	expect(problems).toEqual([]);
});
