import { defineConfig, devices } from '@playwright/test';
import { config } from 'dotenv';

const E2E_BASE_URL = 'http://localhost:3001';

// Carrega .env.test em desenvolvimento (CI já injeta as variáveis via secrets)
if (!process.env.CI) {
    config({ path: '.env.test', override: true });
}

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    reporter: [['line'], ['html', { open: 'never' }]],

    globalSetup: './tests/global-setup.ts',

    use: {
        baseURL: E2E_BASE_URL,
        trace: 'on-first-retry',
        launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
        },
    },

    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
        },
    ],

    webServer: {
        command: process.env.CI ? 'npm run build && npx next start -p 3001' : 'npx next dev --webpack -p 3001',
        url: E2E_BASE_URL,
        reuseExistingServer: false,
        timeout: 120 * 1000,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
            DATABASE_URL: process.env.DATABASE_URL!,
            NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET!,
            NEXTAUTH_URL: E2E_BASE_URL,
            AUTH_TRUST_HOST: 'true',
            E2E_TEST: 'true',
            N8N_WEBHOOK_URL: '',
        },
    },
});