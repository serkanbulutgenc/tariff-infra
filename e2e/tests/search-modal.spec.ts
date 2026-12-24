// The search modal of the header (serkanbulutgenc/tariff-infra#155).
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const icon = (page: Page) =>
	page.getByRole("banner").getByRole("link", { name: "Tarifede ara" });
const dialog = (page: Page) =>
	page.getByRole("dialog", { name: "Tarifede ara" });
const box = (page: Page) => dialog(page).getByRole("combobox");
const options = (page: Page) => dialog(page).getByRole("option");
const highlighted = (page: Page) =>
	dialog(page).getByRole("option", { selected: true });
const said = (page: Page) => dialog(page).getByRole("status");

const hint = "Aramak için bir kod ya da eşya adı yazın.";

/** A Bölüm page: no Kodlu Düğüm, so visiting it leaves no Son Ziyaret. */
async function openModal(page: Page, path = "/bolum/1") {
	await page.goto(path, { waitUntil: "networkidle" });
	await page.keyboard.press("Control+k");
	await expect(box(page)).toBeFocused();
}

test("the shortcut opens it on every public page, and Escape leaves", async ({
	page,
}) => {
	for (const path of ["/", "/ara", "/tarife/0902", "/hakkinda"]) {
		await openModal(page, path);
		await page.keyboard.press("Escape");
		await expect(dialog(page)).toBeHidden();
	}

	await page.goto("/yonetim/kurulum", { waitUntil: "networkidle" });
	await page.keyboard.press("Control+k");
	await expect(dialog(page)).toBeHidden();
});

test("the header icon opens it in place and gets the focus back", async ({
	page,
}) => {
	await page.goto("/bolum/1", { waitUntil: "networkidle" });
	await expect(page.getByRole("banner").getByText("Ctrl K")).toBeVisible();

	await icon(page).click();

	await expect(box(page)).toBeFocused();
	await expect(page).toHaveURL(/\/bolum\/1$/);
	await dialog(page).getByRole("button", { name: "Kapat" }).click();
	await expect(dialog(page)).toBeHidden();
	await expect(icon(page)).toBeFocused();
});

test("on a phone it fills the screen, and there is no key hint", async ({
	page,
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto("/bolum/1", { waitUntil: "networkidle" });
	await expect(page.getByRole("banner").getByText("Ctrl K")).toBeHidden();

	await icon(page).click();

	await expect(dialog(page)).toHaveCSS("width", "360px");
	await expect(dialog(page)).toHaveCSS("height", "740px");
});

test("before typing it hints, or lists the last five Son Ziyaretler", async ({
	page,
}) => {
	await openModal(page);
	await expect(said(page)).toHaveText(hint);
	await expect(options(page)).toHaveCount(0);

	for (const code of ["01", "0101", "010121000000", "02", "09", "0902"]) {
		await page.goto(`/tarife/${code}`, { waitUntil: "networkidle" });
	}
	await openModal(page);

	await expect(options(page)).toHaveCount(5);
	await expect(options(page).first()).toContainText("09.02");
	await expect(highlighted(page)).toHaveCount(0);
	await expect(said(page)).toHaveText("");

	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/tarife\/0902$/);
	await expect(dialog(page)).toBeHidden();
});

test("it suggests as one types, without a request per key", async ({ page }) => {
	await openModal(page);
	const asked: string[] = [];
	page.on("request", (request) => {
		const url = new URL(request.url());
		if (url.pathname === "/api/v1/search/") {
			asked.push(url.searchParams.get("q") ?? "");
		}
	});

	await box(page).pressSequentially("boş fasıl", { delay: 30 });

	// Eight Öneri and the way to the rest.
	await expect(options(page)).toHaveCount(9);
	await expect(options(page).last()).toHaveText("Tüm sonuçları göster");
	await expect(highlighted(page)).toHaveCount(0);
	await expect(box(page)).not.toHaveAttribute("aria-activedescendant");
	expect(asked).toEqual(["boş fasıl"]);

	await options(page).last().click();
	await expect(page).toHaveURL(/\/ara\?q=bo%C5%9F\+fas%C4%B1l$/);
	await expect(dialog(page)).toBeHidden();
});

test("Enter opens the results page until an arrow has picked an entry", async ({
	page,
}) => {
	await openModal(page);
	await box(page).fill("eşek");
	await expect(options(page).first()).toContainText("01.01");
	// A resting mouse picks nothing.
	await options(page).nth(1).hover();
	await box(page).press("Enter");
	await expect(page).toHaveURL(/\/ara\?q=e%C5%9Fek$/);

	await openModal(page);
	await box(page).fill("eşek");
	await expect(options(page).first()).toContainText("01.01");
	await box(page).press("ArrowDown");
	await expect(highlighted(page)).toContainText("01.01");
	// Typing again drops the pick.
	await box(page).press("Space");
	await expect(highlighted(page)).toHaveCount(0);
	await box(page).press("ArrowDown");
	await box(page).press("Enter");
	await expect(page).toHaveURL(/\/tarife\/0101$/);
});

test("Enter does not wait for the suggestions", async ({ page }) => {
	await openModal(page);

	await box(page).fill("eşek");
	await box(page).press("Enter");

	await expect(page).toHaveURL(/\/ara\?q=e%C5%9Fek$/);
});

test("Benzer Sonuç are called similar, here and on /ara", async ({ page }) => {
	const similar = "benzer sonuçlar gösteriliyor";
	await openModal(page);

	await box(page).fill("kahbe");

	await expect(said(page)).toContainText(similar);
	await expect(options(page).first()).toContainText("09");
	await box(page).press("Enter");
	await expect(page.getByRole("main")).toContainText(similar);
});

test("nothing found leads to the Tarife Ağacı", async ({ page }) => {
	await openModal(page);

	await box(page).fill("zzzz");

	await expect(said(page)).toContainText("Sonuç bulunamadı.");
	await said(page).getByRole("link").click();
	await expect(page).toHaveURL(/\/tarife$/);
	await expect(dialog(page)).toBeHidden();
});

for (const colorScheme of ["light", "dark"] as const) {
	for (const [size, viewport] of Object.entries({
		mobile: { width: 360, height: 740 },
		desktop: { width: 1280, height: 720 },
	})) {
		test(`the open modal has no violations, ${colorScheme} ${size}`, async ({
			page,
		}) => {
			await page.emulateMedia({ colorScheme });
			await page.setViewportSize(viewport);
			const check = async () => {
				const { violations } = await new AxeBuilder({ page })
					.include('[role="dialog"]')
					.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
					.analyze();
				expect(
					violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target)}`),
				).toEqual([]);
			};

			await openModal(page);
			await check();
			await box(page).fill("eşek");
			await expect(options(page).first()).toBeVisible();
			await box(page).press("ArrowDown");
			await check();
			await box(page).fill("zzzz");
			await expect(said(page)).toContainText("Sonuç bulunamadı.");
			await check();
		});
	}
}

test("the landing page's box suggests under itself", async ({ page }) => {
	await page.goto("/", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	const field = main.getByRole("combobox", {
		name: "GTİP kodu ya da eşya adı ile ara",
	});
	await expect(main.getByRole("button", { name: "Ara" })).toHaveCount(0);

	await field.fill("eşek");
	await expect(main.getByRole("option").first()).toContainText("01.01");
	await expect(main.getByRole("option", { selected: true })).toHaveCount(0);
	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);

	await field.press("Escape");
	await expect(main.getByRole("option").first()).toBeHidden();
	await expect(field).toHaveValue("eşek");

	await field.press("ArrowDown");
	await field.press("ArrowDown");
	await field.press("Enter");
	await expect(page).toHaveURL(/\/tarife\/0101$/);
});

test("Enter in the landing page's box opens the results", async ({ page }) => {
	await page.goto("/", { waitUntil: "networkidle" });
	const field = page.getByRole("combobox", {
		name: "GTİP kodu ya da eşya adı ile ara",
	});

	await field.fill("eşek");
	await field.press("Enter");

	await expect(page).toHaveURL(/\/ara\?q=e%C5%9Fek$/);
});
