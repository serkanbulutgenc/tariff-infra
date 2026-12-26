// Tarife işlemleri in the panel (#108): upload, try, import into a draft.
// Works on 2028, a year nothing else reads, and leaves its draft behind.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { expectSignedInAs } from "./helpers/account";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);
const password = "uzun-ve-ozgun-parola-42";
const year = "2028";

function django(args: string[], options: { encoding?: "utf8" } = {}) {
	return execFileSync(
		"docker",
		["compose", "-f", composeFile, "exec", "-T", "django", ...args],
		{ maxBuffer: 32 * 1024 * 1024, ...options },
	);
}

/** A staff Hesap with an authenticator app; returns its current code. */
function createYonetici(email: string) {
	const script =
		"import time\n" +
		"from allauth.account.models import EmailAddress\n" +
		"from allauth.mfa.totp.internal import auth\n" +
		"from django.contrib.auth import get_user_model\n" +
		`user = get_user_model().objects.create_user("${email}", "${email}", "${password}", is_staff=True)\n` +
		`EmailAddress.objects.create(user=user, email="${email}", verified=True, primary=True)\n` +
		"secret = auth.generate_totp_secret()\n" +
		"auth.TOTP.activate(user, secret)\n" +
		'print("code=" + auth.format_hotp_value(auth.hotp_value(secret, int(time.time()) // 30)))';
	const output = django(["python", "manage.py", "shell", "-c", script], {
		encoding: "utf8",
	});
	const code = /code=(\d{6})/.exec(output)?.[1];
	if (!code) throw new Error(`no code in: ${output}`);
	return code;
}

async function logIn(page: Page, email: string) {
	const code = createYonetici(email);
	await page.goto("/giris", { waitUntil: "networkidle" });
	const main = page.getByRole("main");
	await main.getByLabel("E-posta").fill(email);
	await main.getByLabel("Parola").fill(password);
	await main.getByRole("button", { name: "Giriş yap" }).click();
	await main.getByLabel("Doğrulama kodu").fill(code);
	await main.getByRole("button", { name: "Doğrula" }).click();
	await expectSignedInAs(page, email);
}

/** The synthetic package, as the stack's own copy of it. */
const synthetic = (name: string) => ({
	name,
	mimeType: name.endsWith(".json") ? "application/json" : "text/csv",
	buffer: django(["cat", `/data/${name}`]),
});

const editionCount = () =>
	django(
		[
			"python",
			"manage.py",
			"shell",
			"-c",
			`from apps.tariff.models import Edition; print("count=%d" % Edition.objects.filter(year=${year}).count())`,
		],
		{ encoding: "utf8" },
	).match(/count=(\d+)/)?.[1];

test("a Yönetici uploads, tries and imports a draft; nobody else gets in", async ({
	page,
	request,
}) => {
	test.setTimeout(180_000);
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	const stamp = Date.now();

	// Not logged in, the endpoints do not exist.
	for (const path of ["tarife/", "tarife/isler/1/"]) {
		expect((await request.get(`/api/v1/yonetim/${path}`)).status()).toBe(404);
	}
	await logIn(page, `tarife-${stamp}@example.com`);

	await page.goto("/yonetim", { waitUntil: "networkidle" });
	await page
		.getByRole("navigation", { name: "Yönetim" })
		.getByRole("link", { name: "Tarife işlemleri" })
		.click();
	const main = page.getByRole("main");
	await expect(
		main.getByRole("heading", { name: "Tarife işlemleri", level: 1 }),
	).toBeVisible();

	// The year being prepared, then its three files.
	await main.getByLabel("Yıl", { exact: true }).fill(year);
	// The step is already this one unless an earlier run left files behind.
	await main.getByRole("button", { name: "1. Yükle" }).click();
	await main
		.getByLabel("Tarife ağacı (tree.json)")
		.setInputFiles(synthetic("tree.json"));
	await main
		.getByLabel("Oranlar (rates.csv)")
		.setInputFiles(synthetic("rates.csv"));
	await main
		.getByLabel("Menşe Grupları (groups.csv)")
		.setInputFiles(synthetic("groups.csv"));
	await main.getByRole("button", { name: "Yükle", exact: true }).click();
	await expect(main.getByText("Dosyalar yüklendi.")).toBeVisible();

	const step = main.locator('[aria-current="step"]');
	const job = (name: string) => main.getByRole("status", { name });
	const dryRun = main.getByRole("button", { name: "Dene", exact: true });
	const importDraft = main.getByRole("button", { name: "Taslağa aktar" });

	// Only the tree's step is shown, and importing is not offered before a try.
	await expect(step).toHaveText(/Tarife ağacı/);
	await expect(dryRun).toBeVisible();
	await expect(importDraft).toHaveCount(0);

	// The try writes nothing and has a report.
	await dryRun.click();
	await expect(
		job("Tarife ağacı 2028, deneme").getByText("Tamamlandı"),
	).toBeVisible({ timeout: 90_000 });
	await expect(main.getByText("hiçbir şey yazılmadı")).toBeVisible();
	expect(editionCount()).toBe("0");

	// Going to look at the upload step and back does not pin the screen there.
	await main.getByRole("button", { name: "Başka dosya yükle" }).click();
	await main.getByRole("button", { name: "2. Tarife ağacı" }).click();

	// The import writes the draft and leads on to the rates.
	await importDraft.click();
	await expect(main.getByText("Aktarıldı: Tarife ağacı 2028")).toBeVisible({
		timeout: 90_000,
	});
	await expect(step).toHaveText(/Oranlar/);
	expect(editionCount()).toBe("1");
	await expect(main.getByText(`${year}: Taslak`)).toBeVisible();

	// The rates and their groups are only taken together.
	const uploadPair = async (rates: ReturnType<typeof synthetic>) => {
		await main.getByLabel("Oranlar (rates.csv)").setInputFiles(rates);
		await main
			.getByLabel("Menşe Grupları (groups.csv)")
			.setInputFiles(synthetic("groups.csv"));
		await main.getByRole("button", { name: "Yükle", exact: true }).click();
	};
	await main.getByRole("button", { name: "Başka dosya yükle" }).click();
	await main
		.getByLabel("Oranlar (rates.csv)")
		.setInputFiles(synthetic("rates.csv"));
	await main.getByRole("button", { name: "Yükle", exact: true }).click();
	await expect(
		main.getByText("rates.csv ve groups.csv birlikte yüklenmeli."),
	).toBeVisible();

	// A refused file says so in the step, and another one takes its place.
	await uploadPair({
		...synthetic("rates.csv"),
		buffer: Buffer.from(
			"code,group,calculable,rate,raw,emy_rate\n999999999999,DU,true,1,,\n",
		),
	});
	await dryRun.click();
	await expect(job("Oranlar 2028, deneme").getByText("Başarısız")).toBeVisible({
		timeout: 90_000,
	});
	await expect(importDraft).toHaveCount(0);
	await main.getByRole("button", { name: "Başka dosya yükle" }).click();
	await uploadPair(synthetic("rates.csv"));

	// Then the rates, the same way.
	await dryRun.click();
	await expect(job("Oranlar 2028, deneme").getByText("Tamamlandı")).toBeVisible(
		{
			timeout: 90_000,
		},
	);
	await importDraft.click();
	await expect(main.getByText("Aktarıldı: Oranlar 2028")).toBeVisible({
		timeout: 90_000,
	});
	await expect(step).toHaveText(/Yayınla/);
	await expect(
		main.getByRole("button", { name: `Yayınla: ${year}` }),
	).toHaveCount(1);

	// The history keeps the jobs; an import took a dump first.
	await main.getByText("Geçmiş: yüklemeler ve işler").click();
	const imported = main
		.getByRole("row")
		.filter({ hasText: "Tarife ağacı 2028, aktarma" })
		.first();
	await expect(imported.getByText(/Döküm: before-2028-tree-/)).toBeVisible();

	const { violations } = await new AxeBuilder({ page })
		.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
		.analyze();
	expect(violations).toEqual([]);
	expect(problems).toEqual([]);
});
