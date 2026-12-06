# Frontend architecture: simplified FSD

Проект использует упрощённое разделение по слоям Feature-Sliced Design. Цель структуры — быстро найти экран, пользовательское действие, доменную логику или общий компонент. Это учебная структура, а не полная реализация всех правил официального FSD.

```text
src/
├── app/                         запуск приложения, providers, маршруты
├── pages/                       страницы, соответствующие URL и сценариям
├── widgets/                     крупные повторно используемые блоки интерфейса
├── features/                    действия пользователя и бизнес-возможности
├── entities/                    доменные сущности, состояние и доступ к данным
├── shared/                      UI-компоненты и глобальные стили
└── main.tsx                     точка входа Vite/React
```

## Где искать код

- `app/App.tsx` — подключает BrowserRouter и WorkspaceProvider, задаёт все маршруты и собирает страницы внутри рабочей оболочки.
- `pages/` — отдельные экраны: регистрация, onboarding, конфигурация, готовность, dashboard, клиенты, операции, отчёты, автоматизации и настройки.
- `widgets/workspace-shell/` — боковая навигация, верхняя панель, место для текущей страницы и статус соединения.
- `widgets/brand/` — бренд-блок приложения, используемый на нескольких страницах.
- `features/workspace-config/` — UI для включения, редактирования и добавления элементов конфигурации.
- `features/workspace-navigation/` — ссылки, которые сохраняют `organization_id` в URL, и быстрые действия.
- `entities/auth/` — тип текущего пользователя, регистрация/вход, access token в памяти и refresh по HttpOnly cookie.
- `entities/workspace/model/types.ts` — типы workspace, его настройки, клиентов и операционных данных.
- `entities/workspace/model/workspace-context.tsx` — React-состояние workspace, команды интерфейса и загрузка данных при открытии.
- `entities/workspace/lib/` — каталог шаблонов бизнеса и фабрика начального предложения.
- `entities/workspace/api/workspaceApi.ts` — HTTP-запросы к FastAPI.
- `shared/ui/` — универсальные элементы представления: заголовок страницы, метрика, статус и строка деталей.
- `shared/styles/flowbiz.css` — стили FlowBiz, адаптивная раскладка и простые переходы.

## Направление зависимостей

`app` собирает приложение из страниц и providers. Страницы могут использовать widgets, features, entities и shared. Features работают с entities и shared. Entities не импортируют страницы или widgets. Shared не знает о бизнес-сценариях приложения.

Путь данных и сессии:

```text
AuthProvider → authApi → FastAPI → User / RefreshSession
Page → workspace context → authenticated workspaceApi → FastAPI → PostgreSQL
```

При загрузке приложения `AuthProvider` пробует обновить сессию по HttpOnly cookie. Защищённые workspace-запросы отправляют access JWT в заголовке Bearer; при 401 клиент один раз обновляет токен и повторяет запрос. Access token не записывается в localStorage или sessionStorage.

Шаблон из `entities/workspace/lib/catalog.ts` используется только как начальное предложение для onboarding. Сохранённые настройки и клиенты загружаются с сервера. LocalStorage/sessionStorage fallback отсутствует.

## Как объяснить преподавателю

«Я разделил frontend по назначению. В `app` находятся запуск и маршруты, в `pages` — экраны, в `widgets` — крупная оболочка приложения, в `features` — действия пользователя, в `entities` — модель и состояние рабочего пространства вместе с API, а в `shared` — общие UI-элементы и стили. Например, экран клиентов лежит в `pages/clients`, форма и запрос проходят через workspace state, а HTTP-запрос находится в `entities/workspace/api/workspaceApi.ts`».

Слои выделены в упрощённом виде: клиентские типы пока входят в модель workspace, а часть экранов содержит локальные презентационные компоненты. Новые фичи можно выделять в отдельные слайсы по мере роста приложения.
