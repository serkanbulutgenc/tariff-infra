// The BTB tab of a Kod page (#142), with BTB_ENABLED on. Off is in membership-off.spec.ts,
// because it restarts the apps.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { type BtbSeed, seedBtbs } from "./helpers/btb";

const horse = "010121000000"; // three BTBs
const many = "010129100000"; // 101 BTBs: one more than the page lists
const none = "010130000000"; // no BTB

const searchUrl = "https://uygulama.gtb.gov.tr/BTBBasvuru/BtbWebArama";

const few: BtbSeed[] = [
	{
		no: "E2E-ESKI",
		codes: [horse],
		validityStart: "2026-11-30",
		description: "Eski kayıt: plastik gövdeli el feneri.",
		rationale: "Genel Kural 1 ve 6.",
	},
	{
		no: "E2E-YENI",
		codes: [horse, none.slice(0, 8)],
		validityStart: "2026-12-22",
		description: "Yeni kayıt: ısıtıcı göz maskesi, usb kablolu.",
		rationale: "8516 pozisyonu açıklama notları.",
	},
	{
		no: "E2E-ORTA",
		codes: [horse],
		validityStart: "2026-12-09",
		description: "Orta kayıt: güç adaptörü.",
		rationale: "Genel Kural 1.",
	},
];

// 101 entries, one more day each: E2E-M-000 is the oldest and is left out.
const lots: BtbSeed[] = Array.from({ length: 101 }, (_, i) => ({
	no: `E2E-M-${String(i).padStart(3, "0")}`,
	codes: [many],
	validityStart: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
	description: `Kayıt ${i}`,
	rationale: `Gerekçe ${i}`,
}));

test.beforeAll(() => {
	seedBtbs([...few, ...lots]);
});

const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const panel = (page: Page) =>
	page.getByRole("region", { name: "Bağlayıcı Tarife Bilgileri" });

async function expectAccessible(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
}

test("a Kod with BTBs has the tab after the calculation, with every entry open", async ({
	page,
}) => {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	await page.goto(`/tarife/${horse}`, { waitUntil: "networkidle" });

	// In the server's HTML: the tab, its count and the entries.
	const html = await (await page.request.get(`/tarife/${horse}`)).text();
	expect(html).toContain("BTB (3)");
	expect(html).toContain("E2E-YENI");

	const tabs = page.getByRole("tablist", { name: "Kalem bilgileri" });
	await expect(tabs.getByRole("tab").last()).toHaveText("BTB (3)");
	await expect(tabs.getByRole("tab").nth(-2)).toHaveText("Vergi hesabı");
	// Detay, or Oranlar for a leaf, stays the first and the one shown.
	await expect(tabs.getByRole("tab").first()).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await expect(panel(page)).toBeHidden();

	await tab(page, "BTB (3)").click();
	await expect(tab(page, "BTB (3)")).toHaveAttribute("aria-selected", "true");
	await expect(panel(page)).toBeVisible();
	await expect(panel(page).getByRole("note")).toContainText(
		"Bağlayıcı tarife bilgisi, verildiği başvuru sahibini ve gümrük idaresini bağlar.",
	);

	// Newest validity start first; each entry in full.
	const entries = panel(page).getByRole("listitem");
	await expect(entries).toHaveCount(3);
	await expect(entries.nth(0)).toContainText("E2E-YENI");
	await expect(entries.nth(0)).toContainText("22/12/2026");
	await expect(entries.nth(0)).toContainText(
		"Yeni kayıt: ısıtıcı göz maskesi, usb kablolu.",
	);
	await expect(entries.nth(0)).toContainText(
		"Gerekçe: 8516 pozisyonu açıklama notları.",
	);
	await expect(entries.nth(1)).toContainText("E2E-ORTA");
	await expect(entries.nth(1)).toContainText("09/12/2026");
	await expect(entries.nth(2)).toContainText("E2E-ESKI");
	await expect(entries.nth(2)).toContainText("30/11/2026");

	// All of them cited here, and no "first 100" line.
	await expect(panel(page)).not.toContainText("İlk 100 kayıt");
	await expect(panel(page)).toContainText(/Son güncelleme: \d{2}\/\d{2}\/\d{4}/);
	await expect(panel(page)).toContainText(
		"Kaynak: T.C. Ticaret Bakanlığı, BTB sorgulama",
	);
	await expect(panel(page)).toContainText(
		"BTB numarasını arama sayfasına yapıştırın.",
	);
	const source = panel(page).getByRole("link", { name: "BTB sorgulama" });
	await expect(source).toHaveAttribute("href", searchUrl);
	await expect(source).toHaveAttribute("target", "_blank");
	await expect(source).toHaveAttribute("rel", /noopener/);
	await expect(source).toHaveAttribute("rel", /noreferrer/);

	await expectAccessible(page);
	expect(problems).toEqual([]);
});

test("a Kod with more than 100 BTBs shows the real count and the first 100", async ({
	page,
}) => {
	await page.goto(`/tarife/${many}`, { waitUntil: "networkidle" });

	await tab(page, "BTB (101)").click();
	await expect(panel(page).getByRole("listitem")).toHaveCount(100);
	await expect(panel(page)).toContainText(
		"İlk 100 kayıt gösteriliyor; tümü için GTB sorgulama sayfasına bakın.",
	);
	await expect(panel(page)).toContainText("E2E-M-100");
	await expect(panel(page)).not.toContainText("E2E-M-000");
});

test("a Kod without a BTB has no tab and no empty box", async ({ page }) => {
	// Cited only by a shorter code: it shows on that code's page, not on this one.
	await page.goto(`/tarife/${none}`, { waitUntil: "networkidle" });

	await expect(page.getByRole("tab", { name: /BTB/ })).toHaveCount(0);
	await expect(panel(page)).toHaveCount(0);
	const html = await (await page.request.get(`/tarife/${none}`)).text();
	expect(html).not.toContain("Bağlayıcı Tarife");
});

test("#btb opens the tab, and #hesap still opens the calculation", async ({
	page,
}) => {
	await page.goto(`/tarife/${horse}#btb`, { waitUntil: "networkidle" });
	await expect(tab(page, "BTB (3)")).toHaveAttribute("aria-selected", "true");
	await expect(panel(page)).toBeVisible();

	// A fresh load: a hash change on the same page does not remount the tabs.
	await page.goto("about:blank");
	await page.goto(`/tarife/${horse}#hesap`, { waitUntil: "networkidle" });
	await expect(tab(page, "Vergi hesabı")).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await expect(panel(page)).toBeHidden();

	// A Kod without a BTB ignores #btb.
	await page.goto(`/tarife/${none}#btb`, { waitUntil: "networkidle" });
	await expect(page.getByRole("tab", { selected: true })).toHaveCount(1);
	await expect(page.getByRole("tab", { name: /BTB/ })).toHaveCount(0);
});

test("the tabs fit a 360 px screen", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto(`/tarife/${horse}`, { waitUntil: "networkidle" });

	const tabs = page.getByRole("tablist", { name: "Kalem bilgileri" });
	await expect(tab(page, "BTB (3)")).toBeVisible();
	const { scroll, client } = await tabs.evaluate((node) => ({
		scroll: node.scrollWidth,
		client: node.clientWidth,
	}));
	expect(scroll).toBeLessThanOrEqual(client);
	const page360 = await page.evaluate(() => ({
		scroll: document.documentElement.scrollWidth,
		client: document.documentElement.clientWidth,
	}));
	expect(page360.scroll).toBeLessThanOrEqual(page360.client);

	// The same by keyboard: the tab is reached with the arrow keys.
	await tab(page, "Vergi hesabı").focus();
	await page.keyboard.press("ArrowRight");
	await expect(tab(page, "BTB (3)")).toBeFocused();
});
