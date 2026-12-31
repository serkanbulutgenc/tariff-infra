// Starting a Yazı in the panel.
import { expect, type Page } from "@playwright/test";

/** From the Yazı list: a Yazı with this title, its editor left open. */
export async function newYazi(page: Page, title: string) {
	await page.getByRole("link", { name: "Yeni Yazı" }).click();
	await page.getByRole("textbox", { name: "Başlık", exact: true }).fill(title);
	// The first autosave gives it an id.
	await expect(page).toHaveURL(/\/yonetim\/yazilar\/\d+/);
}
