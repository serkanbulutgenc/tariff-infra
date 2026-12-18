import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
	["home", "/"],
	["section", "/bolum/1"],
	["heading", "/tarife/0101"],
	["GTİP", "/tarife/010129100000"],
	// The widest rates table: it has the EMY column.
	["GTİP with EMY", "/tarife/090210000000"],
	["calculation", "/tarife/090210000000?cif=1000"],
	["calculator error", "/tarife/010121000000?cif=0"],
	["about", "/hakkinda"],
	["login", "/giris"],
	["sign-up", "/kayit"],
	["password reset", "/parola-sifirla"],
	["account", "/hesap"],
	["privacy", "/gizlilik"],
	["search results", "/ara?q=bo%C5%9F+fas%C4%B1l"],
	["no results", "/ara?q=zzzz"],
	["empty search", "/ara"],
	// Its search box is a second one beside the header's.
	["not found", "/tarife/999999"],
] as const;

const viewports = {
	mobile: { width: 360, height: 740 },
	desktop: { width: 1280, height: 720 },
};

for (const colorScheme of ["light", "dark"] as const) {
	for (const [size, viewport] of Object.entries(viewports)) {
		test.describe(`${colorScheme} ${size}`, () => {
			test.use({ colorScheme, viewport });

			for (const [name, path] of pages) {
				test(`the ${name} page has no serious violations`, async ({ page }) => {
					await page.goto(path, { waitUntil: "networkidle" });
					await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

					const { violations } = await new AxeBuilder({ page })
						.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
						.analyze();

					expect(
						violations
							.filter((v) => v.impact === "serious" || v.impact === "critical")
							.map((v) => `${v.id}: ${v.nodes.map((n) => n.target)}`),
					).toEqual([]);
					// Reflow (WCAG 1.4.10): no sideways scrolling.
					expect(
						await page.evaluate(
							() => document.documentElement.scrollWidth - window.innerWidth,
						),
					).toBeLessThanOrEqual(0);
				});
			}
		});
	}
}

test("a keyboard user can skip to the content", async ({ page }) => {
	await page.goto("/bolum/1", { waitUntil: "networkidle" });

	await page.keyboard.press("Tab");
	const skip = page.getByRole("link", { name: "İçeriğe geç" });
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Tab");

	await expect(page.locator("#icerik :focus")).toHaveCount(1);
});
