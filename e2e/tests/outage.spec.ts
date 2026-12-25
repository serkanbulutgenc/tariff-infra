// Stops Elasticsearch, so it runs on its own, after every other test.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);

function compose(...args: string[]) {
	execFileSync("docker", ["compose", "-f", composeFile, ...args], {
		stdio: "inherit",
	});
}

test.beforeAll(() => {
	compose("stop", "elasticsearch");
});

test.afterAll(() => {
	test.setTimeout(120_000);
	compose("up", "--detach", "--wait", "--no-deps", "elasticsearch");
});

test("with search down the page says so, and browsing still works", async ({
	page,
}) => {
	for (const colorScheme of ["light", "dark"] as const) {
		for (const viewport of [
			{ width: 360, height: 740 },
			{ width: 1280, height: 720 },
		]) {
			await page.emulateMedia({ colorScheme });
			await page.setViewportSize(viewport);
			await page.goto("/ara?q=at", { waitUntil: "networkidle" });

			await expect(page.getByRole("alert")).toContainText(
				"Arama şu anda kullanılamıyor.",
			);
			const { violations } = await new AxeBuilder({ page })
				.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
				.analyze();
			expect(violations).toEqual([]);
		}
	}

	// The search modal says the same.
	await page.goto("/bolum/1", { waitUntil: "networkidle" });
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("combobox").fill("at");
	await expect(dialog.getByRole("status")).toContainText(
		"Arama şu anda kullanılamıyor.",
	);

	// The sections are their own page; search being down does not touch them.
	await page.goto("/tarife");
	await page.getByRole("link", { name: "Detay: Bölüm 1", exact: true }).click();
	await expect(page.getByRole("heading", { level: 1 })).toContainText(
		"Sentetik canlı hayvanlar",
	);
});
