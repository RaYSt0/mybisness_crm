import { test, expect } from '@playwright/test';

test('публичная страница входа доступна, защищённые адреса требуют сессию', async ({ page }) => {
  await page.route(/\/auth\/refresh$/, route => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ detail: 'Сессия истекла. Войдите снова.' }),
  }));

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Войти в аккаунт' })).toBeVisible();
  await expect(page.getByLabel('Рабочая почта')).toBeVisible();
  await expect(page.getByLabel('Пароль')).toBeVisible();

  await page.goto('/clients');
  await expect(page).toHaveURL(/\/login$/);
});
