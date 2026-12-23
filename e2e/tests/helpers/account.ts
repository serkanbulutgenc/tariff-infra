import { expect, type Locator, type Page } from "@playwright/test";

/** The header: a visitor's Giriş yap and Kayıt ol are links in its bar. */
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
