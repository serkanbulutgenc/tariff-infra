import { type BrowserContext, expect, type Page, test } from "@playwright/test";

/** How light the page background is, 0 (black) to 255 (white). */
function backgroundLightness(page: Page) {
	return page.evaluate(() => {
		const context = document.createElement("canvas").getContext("2d");
		if (!context) throw new Error("no canvas");
		context.fillStyle = getComputedStyle(document.body).backgroundColor;
		context.fillRect(0, 0, 1, 1);
		return context.getImageData(0, 0, 1, 1).data[0];
	});
}

async function setThemeCookie(
	context: BrowserContext,
	value: string,
	baseURL: string,
) {
	await context.addCookies([{ name: "theme", value, url: baseURL }]);
}

// Without JavaScript, what renders is what the first paint shows.
test.describe("first paint", () => {
	test.use({ javaScriptEnabled: false });

	for (const { system, cookie, dark } of [
		{ system: "light", cookie: null, dark: false },
		{ system: "dark", cookie: null, dark: true },
		{ system: "light", cookie: "dark", dark: true },
		{ system: "dark", cookie: "light", dark: false },
	] as const) {
		test(`system ${system}, cookie ${cookie} is ${dark ? "dark" : "light"}`, async ({
			page,
			context,
			baseURL,
		}) => {
			await page.emulateMedia({ colorScheme: system });
			if (cookie) await setThemeCookie(context, cookie, baseURL as string);

			await page.goto("/hakkinda");

			const lightness = await backgroundLightness(page);
			if (dark) expect(lightness).toBeLessThan(64);
			else expect(lightness).toBeGreaterThan(192);
		});
	}
});

test("the chosen theme is kept in a cookie, and can be given up", async ({
	page,
	context,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await page.emulateMedia({ colorScheme: "light" });
	await page.goto("/", { waitUntil: "networkidle" });

	// The header's theme button is named for the choice in force.
	const button = page.getByRole("button", { name: /^Tema: / });
	const choose = async (label: string) => {
		await button.click();
		await page.getByRole("menuitem", { name: label }).click();
	};
	const themeCookie = async () =>
		(await context.cookies()).find((c) => c.name === "theme")?.value;
	await expect(button).toHaveAccessibleName("Tema: Sistem");

	await choose("Koyu");
	expect(await backgroundLightness(page)).toBeLessThan(64);
	expect(await themeCookie()).toBe("dark");

	await page.reload({ waitUntil: "networkidle" });
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await expect(button).toHaveAccessibleName("Tema: Koyu");

	// A client-side navigation re-renders the shell: the choice must survive it.
	await page.getByRole("banner").getByRole("link", { name: "Hakkında" }).click();
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hakkında");
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

	await choose("Sistem");
	expect(await backgroundLightness(page)).toBeGreaterThan(192);
	expect(await themeCookie()).toBeUndefined();
	await expect(page.locator("html")).not.toHaveAttribute("data-theme");
	expect(errors).toEqual([]);
});
