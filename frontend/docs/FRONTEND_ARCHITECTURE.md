# Разработка frontend FlowBiz

Запуск описан в [главном README](../../README.md#локальный-запуск). Адрес API задаётся через `VITE_API_URL` в `frontend/.env`.

## Где менять интерфейс

| Путь относительно `frontend/src/` | Назначение |
| --- | --- |
| `app/App.tsx` | Провайдеры React, маршруты и проверка доступа к страницам |
| `pages/` | Экраны и формы |
| `widgets/workspace-shell/` | Меню, поиск и уведомления |
| `features/workspace-navigation/` | Быстрые действия и ссылки, сохраняющие контекст организации |
| `features/workspace-config/` | Редактирование конфигурации |
| `entities/auth/` | Состояние входа, смена пароля и HTTP-запросы авторизации |
| `entities/workspace/` | Типы данных, состояние рабочего пространства, шаблоны и запросы к API |
| `shared/` | Общие компоненты и стили |

Страница вызывает действие из `entities/workspace/model/workspace-context.tsx`. Оно обращается к API через `entities/workspace/api/workspaceApi.ts` и обновляет состояние после ответа сервера. Настройки и рабочие записи хранятся в PostgreSQL. Видимость разделов в интерфейсе следует за разрешениями, полученными от API.

## Команды разработки

Запускайте команды из `frontend`.

```bash
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

Сборка создаёт `dist/`. При размещении frontend настройте отдачу `index.html` для адресов страниц приложения, чтобы они открывались по прямым ссылкам.
