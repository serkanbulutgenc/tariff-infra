// The panel's Yazı list and the page that starts a Yazı (#198).
import { expect, type Page, test } from "@playwright/test";
import { logIn } from "./helpers/panel";
import { seedYazilar } from "./helpers/yazilar";

const stamp = Date.now();
const named = (name: string) => `Liste ${stamp} ${name}`;
// In Turkish order: Ç after C, I before İ, Ş before Z.
const names = [
	"Ankara",
	"Cam",
	"Çay",
	"Dana",
	"Ihlamur",
	"İstanbul",
	"Kasa",
	"Limon",
	"Mum",
	"Nar",
	"Şeker",
	"Zeytin",
];
// The list shows the working copy, which the seed renames on an edited Yazı.
const listed = names.map((name) =>
	named(name === "Dana" ? `${name} TASLAK BAŞLIK` : name),
);

// Signing in, which every test does first, takes most of the default time.
test.describe.configure({ timeout: 90_000 });

test.beforeAll(() => {
	seedYazilar(
		names.map((name) => ({
			slug: `liste-${stamp}-${names.indexOf(name)}`,
			title: named(name),
			state: name === "Cam" ? "live" : name === "Dana" ? "edited" : "draft",
			gazetteDate: name === "Kasa" ? "2020-01-02" : undefined,
			// Long ago: not among the latest on the public pages.
			minutes: -1_000_000,
		})),
	);
});

test.beforeEach(async ({ page }) => {
	await logIn(page, "liste");
});

const main = (page: Page) => page.getByRole("main");
const titles = (page: Page) => main(page).locator("tbody tr").getByRole("link");
const headers = (page: Page) => main(page).getByRole("columnheader");
const count = (page: Page) => main(page).getByRole("status");

/** The list, narrowed to what this file seeded. */
async function openList(page: Page, query = "") {
	await page.goto(`/yonetim/yazilar?q=${stamp}${query}`, {
		waitUntil: "networkidle",
	});
}

async function choose(page: Page, label: string, option: string) {
	await main(page).getByRole("combobox", { name: label }).click();
	await page.getByRole("option", { name: option, exact: true }).click();
}

test("the list is searched, filtered and paged", async ({ page }) => {
	await page.goto("/yonetim/yazilar", { waitUntil: "networkidle" });
	const search = main(page).getByRole("searchbox", { name: "Başlıkta ara" });
	await search.fill(String(stamp));
	await search.press("Enter");

	await expect(count(page)).toHaveText("12 Yazı");
	await expect(titles(page)).toHaveCount(10);
	await main(page).getByRole("button", { name: "Sonraki" }).click();
	await expect(page).toHaveURL(/sayfa=2/);
	await expect(titles(page)).toHaveCount(2);
	await choose(page, "Sayfa başına", "50");
	await expect(page).toHaveURL(/boyut=50/);
	await expect(page).not.toHaveURL(/sayfa=/);
	await expect(titles(page)).toHaveCount(12);

	await choose(page, "Durum", "Güncellenmemiş değişiklik");
	await expect(count(page)).toHaveText("1 Yazı");
	await choose(page, "Durum", "Yayında");
	await expect(count(page)).toHaveText("2 Yazı");
	await choose(page, "Durum", "Yayında değil");
	await expect(count(page)).toHaveText("10 Yazı");
	await choose(page, "Durum", "Tümü");

	await main(page)
		.getByRole("button", { name: "Resmî Gazete önerileri" })
		.click();
	await expect(titles(page)).toHaveText([named("Kasa")]);
	await main(page).getByRole("button", { name: "Tümü" }).click();

	// İ and i are alike, and so are capitals and small letters.
	await search.fill(`LİSTE ${stamp} istanbul`);
	await search.press("Enter");
	await expect(titles(page)).toHaveText([named("İstanbul")]);
	await search.fill(`${stamp} yok`);
	await search.press("Enter");
	await expect(count(page)).toHaveText("Bu filtrelere uyan Yazı yok.");
});

test("the list is sorted, and comes back as it was", async ({ page }) => {
	await openList(page, "&boyut=50");
	const title = main(page).getByRole("button", { name: "Başlık" });
	await title.click();
	await expect(titles(page)).toHaveText(listed);
	await title.click();
	await expect(titles(page)).toHaveText([...listed].reverse());

	// Without the date, last in both directions.
	const date = main(page).getByRole("button", { name: "Gazete tarihi" });
	await date.click();
	await expect(titles(page).first()).toHaveText(named("Kasa"));
	await date.click();
	await expect(page).toHaveURL(/yon=asc/);
	await expect(titles(page).first()).toHaveText(named("Kasa"));

	const view = page.url();
	await titles(page).first().click();
	await main(page).getByRole("link", { name: "Yazılara dön" }).click();
	await expect(page).toHaveURL(view);
	await titles(page).first().click();
	await expect(page).toHaveURL(/\/yazilar\/\d+/);
	await page.goBack();
	await expect(page).toHaveURL(view);
});

test("the columns are chosen and remembered", async ({ page }) => {
	await openList(page);
	await expect(headers(page)).toHaveText([
		"Başlık",
		"Durum",
		"Gazete tarihi",
		"Son kayıt",
	]);
	await main(page).getByRole("button", { name: "Sütunlar" }).click();
	await page.getByRole("menuitemcheckbox", { name: "Yayın tarihi" }).click();
	await page.getByRole("menuitemcheckbox", { name: "Gazete tarihi" }).click();
	await page.keyboard.press("Escape");
	await page.reload({ waitUntil: "networkidle" });
	await expect(headers(page)).toHaveText([
		"Başlık",
		"Durum",
		"Yayın tarihi",
		"Son kayıt",
	]);

	// A narrow screen has these two, whatever was chosen.
	await page.setViewportSize({ width: 390, height: 800 });
	await expect(headers(page)).toHaveText(["Başlık", "Durum"]);
});

test("a new Yazı is saved once it has a title", async ({ page }) => {
	await openList(page);
	await main(page).getByRole("link", { name: "Yeni Yazı" }).click();
	await expect(page).toHaveURL(/\/yonetim\/yazilar\/yeni/);
	const editor = main(page);
	const title = editor.getByRole("textbox", { name: "Başlık", exact: true });
	await expect(editor.getByText("Başlık boş olamaz.")).toHaveCount(0);
	await expect(
		editor.getByRole("button", { name: "Sil", exact: true }),
	).toHaveCount(0);
	await expect(editor.getByRole("button", { name: "Yayınla" })).toBeDisabled();

	// Typing goes on across the first save.
	await title.click();
	await page.keyboard.type(named("yeni"));
	await expect(page).toHaveURL(/\/yazilar\/\d+/);
	await page.keyboard.type(" devam");
	await expect(title).toHaveValue(named("yeni devam"));
	await expect(title).toBeFocused();
	await expect(editor.getByRole("status")).toHaveText("Kaydedildi");

	await editor.getByRole("link", { name: "Yazılara dön" }).click();
	await expect(
		titles(page).filter({ hasText: named("yeni") }),
	).toHaveText([named("yeni devam")]);
});

test("leaving a new Yazı saves it only if it has a title", async ({ page }) => {
	await openList(page);
	await main(page).getByRole("link", { name: "Yeni Yazı" }).click();
	const back = main(page).getByRole("link", { name: "Yazılara dön" });
	await main(page)
		.getByRole("textbox", { name: "Özet" })
		.fill("başlıksız");
	const asked = page.waitForEvent("dialog");
	const click = back.click();
	await (await asked).dismiss();
	await click;
	await expect(page).toHaveURL(/\/yazilar\/yeni/);

	// Left before the autosave: saved all the same, and on the list.
	await main(page)
		.getByRole("textbox", { name: "Başlık", exact: true })
		.fill(named("hemen"));
	await back.click();
	await expect(page).toHaveURL(/\/yonetim\/yazilar\?/);
	await expect(titles(page).filter({ hasText: named("hemen") })).toHaveCount(1);
});

test("a new Yazı can be published straight away", async ({ page }) => {
	await openList(page);
	await main(page).getByRole("link", { name: "Yeni Yazı" }).click();
	const editor = main(page);
	await editor
		.getByRole("textbox", { name: "Başlık", exact: true })
		.fill(named("yayın"));
	// Before the autosave: creates and publishes in one go.
	await editor.getByRole("button", { name: "Yayınla" }).click();
	await expect(page).toHaveURL(/\/yazilar\/\d+/);
	await expect(editor.getByText("Yayında", { exact: true })).toBeVisible();
	await editor.getByRole("button", { name: "Sil", exact: true }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: "Kalıcı olarak sil" })
		.click();
	// Back to the list as it was.
	await expect(page).toHaveURL(new RegExp(`q=${stamp}`));
	await expect(titles(page).filter({ hasText: named("yayın") })).toHaveCount(0);
});
