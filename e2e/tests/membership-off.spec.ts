// Production's state. It restarts the apps, so nothing else may run beside it.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { seedBtbs } from "./helpers/btb";
import { seedYazilar } from "./helpers/yazilar";
import { accountMenu, visitorMenu } from "./helpers/account";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);

// The management panel and the public Yazılar go off with it: production has all
// three off.
function restart(membership: "True" | "False") {
	execFileSync(
		"docker",
		["compose", "-f", composeFile, "up", "--detach", "--wait", "--no-deps"]
			.concat(["django", "front"]),
		{
			stdio: "inherit",
			env: {
				...process.env,
				MEMBERSHIP_ENABLED: membership,
				ADMIN_PANEL_ENABLED: membership,
				YAZI_ENABLED: membership,
				BTB_ENABLED: membership,
			},
		},
	);
}

const stamp = Date.now();
const slug = `kapali-${stamp}`;

test.beforeAll(async ({ request }) => {
	test.setTimeout(180_000);
	// A published Yazı, to prove that it is hidden and not just missing.
	seedYazilar([
		{
			slug,
			title: `Kapalı Yazı ${stamp}`,
			state: "live",
			body: "Görünmemeli.",
			codes: ["010121000000"],
		},
	]);
	// A BTB on a Kod, to prove that it is hidden and not just missing.
	seedBtbs([
		{
			no: "E2E-KAPALI",
			codes: ["010121000000"],
			validityStart: "2026-12-09",
			description: "Görünmemeli.",
			rationale: "Görünmemeli.",
		},
	]);
	restart("False");
	// The proxy may still hold connections to the old containers.
	await expect
		.poll(async () => (await request.get("/api/health/")).status())
		.toBe(200);
	await expect.poll(async () => (await request.get("/")).status()).toBe(200);
	// The proxy pools connections to the old Django. A GET gets past a dead one,
	// but a POST is never retried and comes back "aborted": so wait until a POST
	// has been answered as well, before the tests send theirs.
	await expect
		.poll(
			async () => {
				try {
					return (await request.post("/api/auth/app/v1/auth/login", { data: {} }))
						.status();
				} catch {
					return 0;
				}
			},
			{ intervals: [500, 1000, 2000] },
		)
		.toBe(404);
});

test.afterAll(() => {
	test.setTimeout(180_000);
	restart("True");
});

test("production has it off unless server.env switches it on", () => {
	const config = execFileSync(
		"docker",
		[
			"compose",
			"-f",
			fileURLToPath(
				new URL("../../compose.production.yml", import.meta.url),
			),
			"--env-file",
			fileURLToPath(new URL("../../env/server.env.example", import.meta.url)),
			"config",
			"--format",
			"json",
		],
		{
			encoding: "utf8",
			// Stand-ins for what the server's file and the deploy provide.
			env: {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				DJANGO_SECRET_KEY: "e2e",
				POSTGRES_PASSWORD: "e2e",
				BACK_TAG: "e2e",
				FRONT_TAG: "e2e",
			},
		},
	);
	const { services } = JSON.parse(config);

	for (const name of ["tariff-django", "tariff-front"]) {
		expect(services[name].environment.MEMBERSHIP_ENABLED, name).toBe("False");
		expect(services[name].environment.ADMIN_PANEL_ENABLED, name).toBe("False");
		expect(services[name].environment.YAZI_ENABLED, name).toBe("False");
	}
});

test("with membership off the API has no way in", async ({ request }) => {
	for (const path of [
		"/api/auth/app/v1/config",
		"/api/auth/app/v1/auth/session",
		"/api/auth/app/v1/account/email",
		"/api/v1/me/",
		"/api/v1/me/favorites/",
		"/api/v1/me/recent/",
		"/api/v1/me/lists/",
		"/api/v1/yonetim/oturum/",
		"/api/v1/yonetim/yazilar/",
	]) {
		expect((await request.get(path)).status(), path).toBe(404);
	}
	for (const path of [
		"auth/signup",
		"auth/login",
		"auth/password/request",
		"auth/password/reset",
		"auth/reauthenticate",
		"account/password/change",
		"account/email",
	]) {
		const response = await request.post(`/api/auth/app/v1/${path}`, {
			data: { email: "uye@example.com", password: "uzun-ve-ozgun-parola" },
		});
		expect(response.status(), path).toBe(404);
	}
	for (const path of ["/api/v1/me/export/", "/api/v1/me/delete/"]) {
		const response = await request.post(path, { data: { password: "parola" } });
		expect(response.status(), path).toBe(404);
	}
	const put = await request.put("/api/v1/me/favorites/0101/");
	expect(put.status()).toBe(404);
	const post = await request.post("/api/v1/me/recent/", {
		data: { codes: ["0101"] },
	});
	expect(post.status()).toBe(404);
	expect((await request.delete("/api/v1/me/recent/")).status()).toBe(404);
	const entry = await request.put(
		"/api/v1/me/lists/00000000-0000-4000-8000-000000000000/entries/0101/",
	);
	expect(entry.status()).toBe(404);
	const schema = await (await request.get("/api/v1/openapi.json")).text();
	expect(schema).not.toContain("/api/v1/me/");
	expect(schema).not.toContain("/api/v1/yonetim/");
});

test("with the Yazılar off every public surface is a 404 or not there", async ({
	page,
	request,
}) => {
	for (const path of [
		"/api/v1/yazilar/",
		"/api/v1/yazilar",
		`/api/v1/yazilar/${slug}/`,
		"/api/v1/yazilar/kod/010121000000/",
		"/sitemaps/yazilar.xml",
	]) {
		expect((await request.get(path)).status(), path).toBe(404);
	}
	expect(await (await request.get("/api/v1/openapi.json")).text()).not.toContain(
		"/api/v1/yazilar/",
	);
	const index = await (await request.get("/sitemap.xml")).text();
	expect(index).not.toContain("yazilar");

	for (const path of ["/yazilar", `/yazilar/${slug}`, "/yazilar?page=2"]) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(404);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Sayfa bulunamadı",
		);
	}

	// Nothing of them on the pages that would show them.
	for (const path of ["/", "/tarife/010121000000", "/tarife/0101"]) {
		const html = await (await request.get(path)).text();
		for (const text of ["Yazılar", "Yazı", slug, "İlgili"]) {
			expect(html, `${path}: ${text}`).not.toContain(text);
		}
		await page.goto(path, { waitUntil: "networkidle" });
		await expect(page.getByRole("link", { name: /Yazı/ })).toHaveCount(0);
	}
});

test("with the BTBs off the API has no path and the Kod page has no tab", async ({
	page,
	request,
}) => {
	for (const path of [
		"/api/v1/btb/kod/010121000000/",
		"/api/v1/btb/kod/010121000000",
	]) {
		expect((await request.get(path)).status(), path).toBe(404);
	}
	expect(await (await request.get("/api/v1/openapi.json")).text()).not.toContain(
		"/api/v1/btb/",
	);

	const path = "/tarife/010121000000";
	const html = await (await request.get(path)).text();
	for (const text of ["BTB", "Bağlayıcı Tarife", "E2E-KAPALI"]) {
		expect(html, text).not.toContain(text);
	}
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(`${path}#btb`, { waitUntil: "networkidle" });
	// The page itself is there; only the tab is not.
	await expect(page.getByRole("tab", { name: "Vergi hesabı" })).toBeVisible();
	await expect(page.getByRole("tab", { name: /BTB/ })).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("with membership off the site shows no way in", async ({ page }) => {
	await page.goto("/", { waitUntil: "networkidle" });

	await expect(accountMenu(page)).toHaveCount(0);
	await expect(visitorMenu(page)).toHaveCount(0);
	for (const name of ["Giriş yap", "Kayıt ol", "Aydınlatma Metni"]) {
		await expect(page.getByRole("link", { name })).toHaveCount(0);
	}
	await page.goto("/tarife/010121000000", { waitUntil: "networkidle" });
	await expect(page.getByRole("button", { name: /Favori/ })).toHaveCount(0);
	await expect(page.getByRole("link", { name: "Son Ziyaretler" })).toHaveCount(
		0,
	);
	// No Son Ziyaret is noted: the browser keeps nothing at all.
	expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
	await expect(page.getByRole("button", { name: "Listeye ekle" })).toHaveCount(
		0,
	);
	await expect(page.getByRole("link", { name: "Listeler" })).toHaveCount(0);
	for (const path of [
		"/giris",
		"/kayit",
		"/parola-sifirla",
		"/hesap",
		"/gizlilik",
		"/favoriler",
		"/son-ziyaretler",
		"/listeler",
		"/yonetim",
		"/yonetim/kurulum",
		"/yonetim/yazilar",
	]) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(404);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Sayfa bulunamadı",
		);
		await expect(page.getByLabel("Parola")).toHaveCount(0);
	}
});
