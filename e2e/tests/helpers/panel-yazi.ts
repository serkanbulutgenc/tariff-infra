// Starting a Yazı in the panel.
import { expect, type Page } from "@playwright/test";

/**
 * From the Yazı list: a Yazı with this title, its editor left open. Accepts the
 * form on the list too, which the live front has until
 * serkanbulutgenc/tariff-infra#198 is deployed.
 */
export async function newYazi(page: Page, title: string) {
	const link = page.getByRole("link", { name: "Yeni Yazı" });
	const onList = page.getByLabel("Yeni Yazı'nın başlığı");
	await expect(link.or(onList)).toBeVisible();
	if (await onList.isVisible()) {
		await onList.fill(title);
		await page.getByRole("button", { name: "Yazı oluştur" }).click();
		return;
	}
	await link.click();
	await page.getByRole("textbox", { name: "Başlık", exact: true }).fill(title);
	// The first autosave gives it an id.
	await expect(page).toHaveURL(/\/yonetim\/yazilar\/\d+/);
}
