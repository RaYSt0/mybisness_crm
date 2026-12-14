import { test, expect, type Page, type Route } from '@playwright/test';

const user = { id: 8, full_name: 'Тимур Орлов', email: 'timur@example.ru', created_at: '2026-10-26T00:00:00.000Z' };
const token = { access_token: 'test-access-token', token_type: 'bearer', expires_in: 900, user };

function setupFixture(organizationId: number) {
  return {
    ownerName: user.full_name, email: user.email, businessName: 'Школа «Импульс»',
    workspaceName: 'Школа «Импульс»', category: 'sport', description: 'Футбольная секция',
    organizationId, configurationVersion: 1, createdAt: '2026-10-26T00:00:00.000Z',
    entities: [
      { id: 'clients', name: 'Клиент', plural: 'Клиенты', section: 'clients', enabled: true, fields: [] },
      { id: 'groups', name: 'Группа', plural: 'Группы', section: 'groups', enabled: true, fields: [] },
      { id: 'tasks', name: 'Задача', plural: 'Задачи', section: 'tasks', enabled: true, fields: [] },
      { id: 'automations', name: 'Правило', plural: 'Автоматизации', section: 'automations', enabled: true, fields: [] },
    ],
    processes: [],
    automations: [{ id: 'a', title: 'Напоминание о записи', detail: 'Напомнить за день', enabled: true }],
  };
}

async function reply(route: Route, body: unknown, status = 200) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockAuth(page: Page, initialSession = false) {
  let authenticated = initialSession;
  await page.route(/\/auth\/refresh$/, route => authenticated
    ? reply(route, token)
    : reply(route, { detail: 'Сессия истекла. Войдите снова.' }, 401));
  await page.route(/\/auth\/register$/, async route => {
    authenticated = true;
    await reply(route, token, 201);
  });
  await page.route(/\/auth\/login$/, async route => {
    authenticated = true;
    await reply(route, token);
  });
  await page.route(/\/auth\/logout$/, async route => {
    authenticated = false;
    await route.fulfill({ status: 204, body: '' });
  });
}

async function mockWorkspaceApi(page: Page, organizationId: number, initialConfig = setupFixture(organizationId), options: { failCreate?: boolean; missingWorkspace?: boolean } = {}) {
  let config = initialConfig;
  await page.route(/\/organizations\/\d+\/operations$/, route => reply(route, {
    schedule: [], groups: [], team: [], payments: [], documents: [], tasks: [],
  }));
  const clients: Array<Record<string, any>> = [];
  let nextId = 1;

  await page.route(/\/organizations(?:\?.*)?$/, async route => {
    const request = route.request();
    if (request.method() === 'POST') return reply(route, { id: organizationId }, 201);
    return reply(route, { items: [{ id: organizationId, name: config.businessName, business_type: config.category }], total: 1 });
  });
  await page.route(/\/organizations\/(\d+)\/workspace$/, async route => {
    if (options.missingWorkspace) return reply(route, { detail: 'Организация не найдена' }, 404);
    if (route.request().method() === 'PUT') {
      config = JSON.parse(route.request().postData() || '{}').configuration;
      return reply(route, { organization_id: organizationId, version: 2, configuration: config });
    }
    return reply(route, { organization_id: organizationId, version: 2, configuration: config });
  });
  await page.route(/\/organizations\/(\d+)\/clients(?:\/([\d]+))?(?:\?.*)?$/, async route => {
    const path = new URL(route.request().url()).pathname;
    const clientId = path.match(/\/clients\/(\d+)$/)?.[1];
    const request = route.request();
    if (request.method() === 'POST') {
      if (options.failCreate) return reply(route, { detail: 'Проверьте заполненные поля клиента.' }, 422);
      const input = JSON.parse(request.postData() || '{}');
      const now = new Date().toISOString();
      const created = { id: nextId++, organization_id: organizationId, ...input, created_at: now, updated_at: now };
      clients.unshift(created);
      return reply(route, created, 201);
    }
    if (clientId && request.method() === 'PATCH') {
      const current = clients.find(client => String(client.id) === clientId);
      if (!current) return reply(route, { detail: 'Клиент не найден' }, 404);
      Object.assign(current, JSON.parse(request.postData() || '{}'), { updated_at: new Date().toISOString() });
      return reply(route, current);
    }
    if (clientId && request.method() === 'DELETE') {
      const index = clients.findIndex(client => String(client.id) === clientId);
      if (index < 0) return reply(route, { detail: 'Клиент не найден' }, 404);
      clients.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (clientId) {
      const current = clients.find(client => String(client.id) === clientId);
      return current ? reply(route, current) : reply(route, { detail: 'Клиент не найден' }, 404);
    }
    const search = new URL(request.url()).searchParams.get('search')?.toLowerCase();
    const results = search ? clients.filter(client => client.name.toLowerCase().includes(search)) : clients;
    return reply(route, { items: results, total: results.length });
  });
  await page.route(/\/organizations\/(\d+)\/dashboard-summary$/, route => reply(route, {
    total_clients: clients.length,
    active_clients: clients.filter(client => client.status === 'active').length,
    new_clients: clients.filter(client => client.status === 'new').length,
    attention_clients: clients.filter(client => client.status === 'attention').length,
  }));
  return clients;
}

test('регистрация → создание рабочего пространства → CRUD клиента → выход и повторный вход', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await mockAuth(page);
  const clients = await mockWorkspaceApi(page, 57);

  await page.goto('/register');
  await page.getByLabel('Ваше имя').fill('Тимур Орлов');
  await page.getByLabel('Рабочая почта').fill('timur@example.ru');
  await page.getByLabel('Пароль').fill('strong-password');
  await page.getByLabel('Название бизнеса').fill('Школа «Импульс»');
  await page.getByRole('button', { name: 'Продолжить' }).click();

  await expect(page.getByRole('heading', { name: /Чем занимается ваш бизнес/ })).toBeVisible();
  await page.getByRole('button', { name: /Спорт/ }).click();
  await page.getByLabel(/Расскажите немного/).fill('Детская футбольная секция. Нужны группы и контроль расписания.');
  await page.getByRole('button', { name: 'Предложить структуру' }).click();
  await expect(page).toHaveURL(/\/configure$/);
  await page.getByRole('button', { name: 'Подтвердить конфигурацию' }).click();
  await page.getByRole('button', { name: 'Создать рабочее пространство' }).click();
  await expect(page).toHaveURL(/organization_id=57/);
  await expect(page.getByRole('heading', { name: /Доброе утро, Тимур/ })).toBeVisible();
  await expect(page.getByText('PostgreSQL · организация #57')).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Клиенты' }).click();
  await page.getByRole('button', { name: 'Добавить клиента' }).click();
  await page.getByLabel('Имя', { exact: true }).fill('Анна Смирнова');
  await page.getByLabel('Телефон').fill('+79990000000');
  await page.getByLabel('Email').fill('anna@example.ru');
  await page.getByText("Дополнительно", { exact: true }).click();
  await page.getByLabel('Группа или сегмент').fill('Группа А');
  await page.getByRole('button', { name: 'Сохранить клиента' }).click();
  await expect(page.getByText('Анна Смирнова')).toBeVisible();

  await page.getByRole('link', { name: 'Открыть Анна Смирнова' }).click();
  await page.getByRole('button', { name: 'Изменить данные' }).click();
  await page.getByLabel('Статус').selectOption('active');
  await page.getByLabel('Телефон').fill('+79991112233');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByText('+79991112233')).toBeVisible();

  await page.reload();
  await page.getByRole('navigation').getByRole('link', { name: 'Клиенты' }).click();
  await expect(page.getByText('Анна Смирнова')).toBeVisible();
  await expect(page.getByText('+79991112233')).toBeVisible();
  await expect(page.getByText('Активен')).toBeVisible();

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('link', { name: 'Открыть Анна Смирнова' }).click();
  await page.getByRole('button', { name: 'Удалить' }).click();
  await expect(page).toHaveURL(/\/clients\?organization_id=57/);
  await expect(page.getByText('В базе пока нет клиентов. Добавьте первую запись.')).toBeVisible();
  expect(clients).toHaveLength(0);

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Рабочая почта').fill('timur@example.ru');
  await page.getByLabel('Пароль').fill('strong-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/organization_id=57/);
  await expect(page.getByRole('heading', { name: /Доброе утро, Тимур/ })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('адаптивная навигация и автоматизация сохраняются через API', async ({ page }) => {
  await mockAuth(page, true);
  await mockWorkspaceApi(page, 77);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?organization_id=77');
  await expect(page.getByRole('heading', { name: /Доброе утро, Тимур/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Автоматизации' }).click();
  await page.getByRole('button', { name: 'Отключить автоматизацию' }).click();
  await expect(page.getByRole('button', { name: 'Включить автоматизацию' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Автоматизации' }).click();
  await expect(page.getByRole('button', { name: 'Включить автоматизацию' })).toBeVisible();
});

test('ошибка API и недоступное рабочее пространство показаны пользователю', async ({ page }) => {
  await mockAuth(page, true);
  await mockWorkspaceApi(page, 404, setupFixture(404), { missingWorkspace: true });
  await page.goto('/?organization_id=404');
  await expect(page.getByRole('heading', { name: /Чем занимается ваш бизнес/ })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Организация не найдена');
});

test('ошибка валидации сохранения не добавляет локальную запись', async ({ page }) => {
  await mockAuth(page, true);
  await mockWorkspaceApi(page, 88, setupFixture(88), { failCreate: true });
  await page.goto('/?organization_id=88');
  await page.getByRole('navigation').getByRole('link', { name: 'Клиенты' }).click();
  await page.getByRole('button', { name: 'Добавить клиента' }).click();
  await page.getByLabel('Имя', { exact: true }).fill('Не сохранённый клиент');
  await page.getByRole('button', { name: 'Сохранить клиента' }).click();
  await expect(page.getByRole('alert')).toHaveText('Проверьте заполненные поля клиента.');
  await expect(page.getByRole('heading', { name: 'Добавить клиента' })).toBeVisible();
  await expect(page.getByText('Не сохранённый клиент', { exact: true })).toHaveCount(0);
});
