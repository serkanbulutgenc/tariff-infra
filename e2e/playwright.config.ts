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
			testIgnore: "outage.spec.ts",
			use: { ...devices["Desktop Chrome"] },
		},
		// Takes search down, so nothing else may run beside it.
		{
			name: "outage",
			testMatch: "outage.spec.ts",
			dependencies: ["chromium"],
			use: { ...devices["Desktop Chrome"] },
		},
	],
});
