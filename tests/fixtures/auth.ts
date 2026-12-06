// tests/fixtures/auth.ts
import { expect, Page } from "@playwright/test"

export async function login(page: Page, email: string, senha: string) {
    await page.goto("/login", { waitUntil: "domcontentloaded" })
    await page.waitForLoadState("networkidle")
    await page.getByPlaceholder("consultor@padronizaba.com.br").fill(email)
    await page.getByPlaceholder("••••••••").fill(senha)
    await page.getByRole("button", { name: /entrar no sistema/i }).click()
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 })
}