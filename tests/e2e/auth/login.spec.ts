import { test, expect } from '@playwright/test';

const BASE_URL = 'http://localhost:3001';

test.describe('Página de Login e Proteção', () => {

    test('deve exibir o formulário de login corretamente', async ({ page }) => {
        await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });

        await expect(page.locator('form')).toBeVisible();
    });

    test('deve remover credenciais de uma URL antiga da página de login', async ({ page }) => {
        await page.goto(`${BASE_URL}/login?email=teste%40example.com&password=senha-de-teste`, { waitUntil: 'domcontentloaded' });

        await expect(page).toHaveURL(`${BASE_URL}/login`);
    });

    test('deve enviar o formulário sem expor credenciais na URL mesmo sem JavaScript', async ({ browser }) => {
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();

        try {
            await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });

            await expect(page.locator('form')).toHaveAttribute('method', 'post');
            await page.getByPlaceholder('consultor@padronizaba.com.br').fill('teste@example.com');
            await page.getByPlaceholder('••••••••').fill('senha-de-teste');
            await page.getByRole('button', { name: /entrar no sistema/i }).click();

            await expect(page).not.toHaveURL(/email=|password=|senha-de-teste|teste%40example\.com/i);
        } finally {
            await context.close();
        }
    });

    test('deve redirecionar usuário não autenticado ao tentar acessar /usuarios', async ({ page }) => {
        await page.goto(`${BASE_URL}/usuarios`, { waitUntil: 'domcontentloaded' });

        await expect(page).toHaveURL(/.*login/);
    });
});