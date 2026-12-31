import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests",
	// The deploy gate runs without retries: a flaky test is a failing test.
	retries: 0,
	reporter: "list",
	use: {
		baseURL: process.env.BASE_URL ?? "http://localhost:8080",
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "chromium",
			testIgnore: [
				"outage.spec.ts",
				"membership-off.spec.ts",
				"new-edition.spec.ts",
				"publish.spec.ts",
				"items.spec.ts",
				"ulke.spec.ts",
				"atif.spec.ts",
				"yazi-list.spec.ts",
			],
			use: { ...devices["Desktop Chrome"] },
		},
		// Publishes a Yazı for a while, which yazilar.spec.ts would see on the home
		// page.
		{
			name: "atif",
			testMatch: "atif.spec.ts",
			dependencies: ["chromium"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Publishes a Yazı for a while too.
		{
			name: "yazi-list",
			testMatch: "yazi-list.spec.ts",
			dependencies: ["chromium"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Writes into the current edition, and runs panel jobs as tarife.spec does:
		// the server takes one at a time.
		{
			name: "items",
			testMatch: "items.spec.ts",
			dependencies: ["chromium"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Gives the current edition an Ülke membership, which changes its GTİP
		// pages, and takes it away again.
		{
			name: "ulke",
			testMatch: "ulke.spec.ts",
			dependencies: ["items"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Takes search down, so nothing else may run beside it.
		{
			name: "outage",
			testMatch: "outage.spec.ts",
			dependencies: ["ulke", "yazi-list"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Restarts the apps with membership off, after everything else.
		{
			name: "membership-off",
			testMatch: "membership-off.spec.ts",
			dependencies: ["outage"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Publishes another year's edition, which every other spec would see.
		{
			name: "new-edition",
			testMatch: "new-edition.spec.ts",
			dependencies: ["membership-off"],
			use: { ...devices["Desktop Chrome"] },
		},
		// Publishes and rolls back editions, which every other spec would see.
		{
			name: "publish",
			testMatch: "publish.spec.ts",
			dependencies: ["new-edition"],
			use: { ...devices["Desktop Chrome"] },
		},
	],
});
