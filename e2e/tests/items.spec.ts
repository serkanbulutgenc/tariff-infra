// Editing items in the panel (#167, #172): a Yönetici's edit reaches the public
// page, and the items file fills values without replacing one edited by hand.
// All write into 2026 itself; a name or rate is put back afterwards.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { expectSignedInAs } from "./helpers/account";
import { freshCode, totp, used } from "./helpers/totp";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const password = "uzun-ve-ozgun-parola-42";
const edited = "010900000000";
const corrected = "100111000000";
const filled = "010210000011";
const section = 15;

function shell(script: string) {
	return execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django"].concat([
			"python",
			"manage.py",
			"shell",
			"-c",
			script,
		]),
		{ encoding: "utf8" },
	);
}

/** Empties the items of this spec, hand edits too: a kept stack has old ones. */
const reset = () =>
	shell(
		"from django.db.models import Q\n" +
			"from apps.tariff import items\n" +
			"from apps.tariff.models import Edition, Node, Rate\n" +
			"edition = Edition.objects.get(year=2026)\n" +
			// The name and the AB rate, to what they were before the first edit.
			`first = lambda field: edition.corrections.filter(code="${filled}", field=field).order_by("pk").first()\n` +
			`if first("name"): Node.objects.filter(edition=edition, code="${filled}").update(name=first("name").old, name_by_hand=False)\n` +
			`if first("rate"): Rate.objects.filter(node__edition=edition, node__code="${filled}", group__code="AB").update(rate=0)\n` +
			`edition.rate_edits.filter(code="${filled}").delete()\n` +
			`edition.corrections.filter(code__in=["${edited}", "${corrected}", "${filled}"]).delete()\n` +
			`mine = Q(code__in=["${edited}", "${corrected}", "${filled}"]) | Q(section_no=${section})\n` +
			'Node.objects.filter(mine, edition=edition).update(description_detail="", unit="", legal_limit=None, description_by_hand=False, unit_by_hand=False, legal_limit_by_hand=False, edited_at=None, edited_by_id=None)\n' +
			"items.mark_changed(edition)",
	);

/** A new staff Hesap with an authenticator app, signed in; returns its secret. */
async function logIn(page: Page) {
	const email = `kalem-${Date.now()}@example.com`;
	const output = shell(
		"from allauth.account.models import EmailAddress\n" +
			"from allauth.mfa.totp.internal import auth\n" +
			"from django.contrib.auth import get_user_model\n" +
			`user = get_user_model().objects.create_user("${email}", "${email}", "${password}", is_staff=True)\n` +
			`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)\n` +
			"secret = auth.generate_totp_secret()\n" +
			"auth.TOTP.activate(user, secret)\n" +
			'print("secret=" + secret)',
	);
	const secret = /secret=([A-Z2-7]+)/.exec(output)?.[1];
	if (!secret) throw new Error(`no secret in: ${output}`);
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	const code = totp(secret, Math.floor(Date.now() / 30_000));
	used.add(code);
	await main.getByLabel("Doğrulama kodu").fill(code);
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expectSignedInAs(page, email);
	return secret;
}

/** Opens one item of 2026 in the panel. */
async function openItem(page: Page, code: string) {
	await page.goto(`/yonetim/kalemler/2026/${code}`, {
		waitUntil: "networkidle",
	});
}

async function chooseUnit(page: Page, unit: string) {
	await page.getByRole("combobox", { name: "Ölçü Birimi" }).click();
	await page.getByRole("option", { name: unit, exact: true }).click();
}

async function save(page: Page) {
	const main = page.getByRole("main");
	await main.getByRole("button", { name: "Kaydet", exact: true }).click();
	await expect(main.getByText("Kaydedildi.")).toBeVisible();
}

/** What a Ziyaretçi sees: a browser of its own, so nothing is cached. */
async function asVisitor(
	browser: Browser,
	path: string,
	check: (page: Page) => Promise<void>,
) {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(path);
	await check(page);
	await context.close();
}

const description = (page: Page) =>
	page.getByRole("region", { name: "Açıklama" });
const facts = (page: Page) =>
	page.getByRole("region", { name: "Cetvel bilgileri" });

test.beforeAll(reset);
test.afterAll(reset);

test("a Yönetici's Açıklama, unit and limit are on the public page", async ({
	page,
	browser,
}) => {
	test.setTimeout(90_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	await logIn(page);

	// Found by its Kod.
	await page.goto("/yonetim", { waitUntil: "networkidle" });
	await page
		.getByRole("navigation", { name: "Yönetim" })
		.getByRole("link", { name: "Kalem bilgileri" })
		.click();
	const main = page.getByRole("main");
	await main.getByLabel("Kod ya da eşya adı").fill(edited);
	await main.getByRole("button", { name: "Bul" }).click();
	// By its full name: the tree's rows stay until the search answers.
	await main
		.getByRole("link", { name: "Düzenle: 0109.00.00.00.00", exact: true })
		.click();

	await main
		.getByRole("textbox", { name: "Açıklama", exact: true })
		.fill("Elle yazılan **sentetik** açıklama");
	await chooseUnit(page, "Çift");
	await main
		.getByRole("textbox", { name: "Kanuni Vergi Haddi (%)" })
		.fill("12,5");
	await save(page);

	await asVisitor(browser, `/tarife/${edited}`, async (visitor) => {
		await expect(description(visitor)).toContainText(
			"Elle yazılan sentetik açıklama",
		);
		await expect(facts(visitor)).toContainText("Çift");
		await expect(facts(visitor)).toContainText("%12,5");
	});
	expect(problems).toEqual([]);
});

test("an item is found down the tree, and Back finds the tree as it was", async ({
	page,
}) => {
	test.setTimeout(90_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	await logIn(page);

	await page.goto("/yonetim/kalemler", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	for (const branch of ["Bölüm 1", "01", "01.01"]) {
		await main
			.getByRole("button", { name: `Altındakiler: ${branch}`, exact: true })
			.click();
	}
	const horse = main.getByRole("link", { name: /0101\.21\.00\.00\.00/ });
	await horse.click();
	await expect(
		main.getByRole("textbox", { name: "Açıklama", exact: true }),
	).toBeVisible();

	await page.goBack();
	await expect(horse).toBeVisible();
	expect(problems).toEqual([]);
});

test("a new name and rate of the Geçerli Sürüm need a code, then are public", async ({
	page,
	browser,
	request,
}) => {
	test.setTimeout(120_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	const secret = await logIn(page);
	await openItem(page, filled);
	const main = page.getByRole("main");
	const save = main.getByRole("button", { name: "Kaydet", exact: true });

	const name = main.getByRole("textbox", { name: "Eşya adı", exact: true });
	const renamed = `${await name.inputValue()} paneldendüzeltildi`;
	await name.fill(renamed);
	await main
		.getByRole("group", { name: /\(AB\)/ })
		.getByRole("textbox", { name: "GV (%)" })
		.fill("3");
	await expect(save).toBeDisabled();
	await main
		.getByRole("textbox", { name: "Doğrulayıcı uygulama kodu" })
		.fill(freshCode(secret));
	await save.click();
	await expect(main.getByText("Kaydedildi.")).toBeVisible();
	const history = main.getByRole("region", { name: "Değişiklik geçmişi" });
	await expect(history.getByText("Oran (AB)")).toBeVisible();

	const node = await (await request.get(`/api/v1/nodes/${filled}/`)).json();
	expect(node.name).toBe(renamed);
	expect(
		node.rates.find((r: { group: { code: string } }) => r.group.code === "AB")
			.rate,
	).toBe("3");
	await asVisitor(browser, `/tarife/${filled}`, async (visitor) => {
		await expect(visitor.getByRole("main")).toContainText("paneldendüzeltildi");
	});
	// The worker builds the search index again.
	await expect
		.poll(
			async () =>
				(await (await request.get(`/api/v1/search/?q=${filled}`)).json())
					.results[0]?.name,
			{ timeout: 60_000 },
		)
		.toContain("paneldendüzeltildi");
	expect(problems).toEqual([]);
});

test("the items file fills values and keeps a hand edit", async ({
	page,
	browser,
	request,
}) => {
	test.setTimeout(180_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	await logIn(page);

	// Only the unit of this one is edited by hand.
	await openItem(page, corrected);
	await chooseUnit(page, "Karat");
	await save(page);

	const file = [
		"code,section_no,unit,limit,description",
		`${corrected},,Baş,250,`,
		`${filled},,-,0,Dosyadan gelen açıklama`,
		`,${section},,,Dosyadan gelen Bölüm notu`,
	].join("\n");
	await page.goto("/yonetim/tarife", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("Kalem bilgileri (items.csv)").setInputFiles({
		name: "items.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(`${file}\n`),
	});
	await main.getByRole("button", { name: "Yükle", exact: true }).click();
	await expect(main.getByText("Dosyalar yüklendi.")).toBeVisible();

	await main.getByLabel("İşlem").click();
	await page.getByRole("option", { name: "Kalem bilgileri" }).click();
	await main.getByLabel("Yıl").fill("2026");
	const node = async () =>
		(await request.get(`/api/v1/nodes/${filled}/`)).json();

	// The try lists what is kept and writes nothing.
	await main.getByRole("button", { name: "Dene", exact: true }).click();
	const start = main.getByRole("button", { name: "Geçerli Sürüm'e aktar" });
	await expect(start).toBeEnabled({ timeout: 60_000 });
	await main
		.getByRole("row")
		.filter({ hasText: "Kalem bilgileri 2026, deneme" })
		.first()
		.getByRole("button", { name: /Raporu göster/ })
		.click();
	await expect(main.getByText("Elle düzeltildiği için korunan: 1")).toBeVisible();
	await expect(
		main.getByText(new RegExp(`${corrected} Ölçü Birimi: .*Karat.*Baş`)),
	).toBeVisible();
	expect((await node()).unit).toBeNull();

	await start.click();
	await expect
		.poll(async () => (await node()).unit, { timeout: 60_000 })
		.toBe("Birim yok");
	await expect(
		main
			.getByRole("row")
			.filter({ hasText: "Kalem bilgileri 2026, aktarma" })
			.first()
			.getByText("Tamamlandı"),
	).toBeVisible({ timeout: 60_000 });

	await asVisitor(browser, `/tarife/${corrected}`, async (visitor) => {
		await expect(facts(visitor)).toContainText("Karat");
		await expect(facts(visitor)).not.toContainText("Baş");
		await expect(facts(visitor)).toContainText("%250");
	});
	await asVisitor(browser, `/tarife/${filled}`, async (visitor) => {
		await expect(facts(visitor)).toContainText("Birim yok");
		await expect(facts(visitor)).toContainText("%0");
		await expect(description(visitor)).toContainText("Dosyadan gelen açıklama");
	});
	await asVisitor(browser, `/bolum/${section}`, async (visitor) => {
		await expect(description(visitor)).toContainText(
			"Dosyadan gelen Bölüm notu",
		);
	});
	expect(problems).toEqual([]);
});
