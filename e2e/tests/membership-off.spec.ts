// Production's state. It restarts the apps, so nothing else may run beside it.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const composeFile = fileURLToPath(
	new URL("../../compose.local.yml", import.meta.url),
);

// The management panel goes off with it: production has both off.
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
			},
		},
	);
}

test.beforeAll(async ({ request }) => {
	test.setTimeout(180_000);
	restart("False");
	// The proxy may still hold connections to the old containers.
	await expect
		.poll(async () => (await request.get("/api/health/")).status())
		.toBe(200);
	await expect.poll(async () => (await request.get("/")).status()).toBe(200);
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

test("with membership off the site shows no way in", async ({ page }) => {
	await page.goto("/", { waitUntil: "networkidle" });

	await expect(page.getByRole("navigation", { name: "Hesap" })).toHaveCount(0);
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
