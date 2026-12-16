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
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
