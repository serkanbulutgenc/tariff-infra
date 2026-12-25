import { expect, type Locator, type Page } from "@playwright/test";

/** The header of every page. */
export const header = (page: Page): Locator => page.getByRole("banner");

/** The account menu's button, named "Hesabım: <e-posta>" while signed in. */
export const accountMenu = (page: Page, email?: string): Locator =>
	page.getByRole("button", {
		name: email ? `Hesabım: ${email}` : /^Hesabım: /,
	});

export async function expectSignedInAs(page: Page, email: string) {
	await expect(accountMenu(page, email)).toBeVisible();
}

/** Opens the account menu and chooses one of its items. */
export async function chooseFromAccountMenu(page: Page, name: string) {
	await accountMenu(page).click();
	await page.getByRole("menuitem", { name, exact: true }).click();
}

// A visitor's Giriş yap, Kayıt ol and Son Ziyaretler are in a menu behind the
// header's icon. They were links in the header itself before, and the deploy
// gate runs these tests against both front images: each helper takes either.

/** The visitor menu's button. */
export const visitorMenu = (page: Page): Locator =>
	header(page).getByRole("button", { name: "Giriş ve kayıt" });

/** The header shows a visitor. */
export async function expectVisitor(page: Page) {
	await expect(
		visitorMenu(page).or(header(page).getByRole("link", { name: "Giriş yap" })),
	).toBeVisible();
}

/** Follows one of a visitor's ways in from the header. */
export async function chooseAsVisitor(page: Page, name: string) {
	const menu = visitorMenu(page);
	const link = header(page).getByRole("link", { name, exact: true });
	await expect(menu.or(link)).toBeVisible();
	if (await menu.isVisible()) {
		await menu.click();
		await page.getByRole("menuitem", { name, exact: true }).click();
	} else {
		await link.click();
	}
}
