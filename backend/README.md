# Backend · лабораторные №2–5

Серверная часть FlowBiz на FastAPI. Хранит пользователей, сессии обновления токенов, организации, конфигурацию рабочего пространства и клиентов в PostgreSQL через SQLAlchemy 2.x. Организация принадлежит пользователю; клиенты связаны с организацией через `organization_id`. Защищённые маршруты требуют bearer access JWT и проверяют владельца организации. Refresh token выдаётся как HttpOnly cookie, в PostgreSQL хранится только его SHA-256-хэш. API студентов удалён.

## Структура

```text
app/
  main.py                 создание FastAPI-приложения
  api/routes/             HTTP-маршруты auth, организаций, клиентов и конфигурации
  api/dependencies/       извлечение текущего пользователя из access token
  core/                   настройки окружения и криптографические функции
  db/                     engine, сессии, база и инициализация схемы
  models/                 пользователи, refresh-сессии, организации и клиенты
  schemas/                проверка auth, организации, workspace и client DTO
  repositories/           запросы к SQLAlchemy и серверные агрегаты
  services/               бизнес-правила, сессии и tenant ownership checks
tests/                    API-проверки на SQLite in-memory
```

## Запуск с PostgreSQL

Из корня репозитория запустите базу данных:

```bash
docker compose up -d db
```

Compose публикует базу на `localhost:5433`, чтобы не конфликтовать с локально установленным PostgreSQL на стандартном порту. Если Docker недоступен, установите PostgreSQL и создайте базу `mybusiness_crm` и пользователя с правами на её таблицы; при другом адресе поправьте `DATABASE_URL`.

Затем в `backend/`:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

`backend/.env.example` согласован с локальным Compose портом и пользователем. Если меняете пароль PostgreSQL, синхронизируйте `DATABASE_URL` и `POSTGRES_PASSWORD`. Укажите собственный случайный `AUTH_JWT_SECRET`; не коммитьте `.env` и не помещайте реальные секреты в Git. Для production также включите `REFRESH_COOKIE_SECURE=true` и используйте HTTPS.

```bash
uvicorn app.main:app --reload --port 8001
```

Локальное приложение создаёт отсутствующие таблицы при запуске и добавляет `owner_user_id` в прежнюю таблицу организаций без удаления записей. Для последующих изменений схемы следует перейти на Alembic.

Если база уже использовалась с прежней моделью `students`, старую таблицу `students` это изменение не удаляет: `create_all` не удаляет существующие таблицы. Она больше не доступна через API. Удалять физическую таблицу и хранящиеся в ней записи следует отдельно, только после проверки и резервной копии.

Документация API: <http://127.0.0.1:8001/docs>. Проверка состояния: `GET /health` или `GET /api/v1/health`.

## Модель данных

- `users`: имя, уникальная нормализованная почта, PBKDF2-хэш пароля, активность.
- `refresh_sessions`: user id, SHA-256-хэш refresh token, срок действия и время отзыва.
- `organizations`: название бизнеса, `owner_user_id`, контакт владельца, пресет, включённые модули.
- `clients`: имя, контакты, статус, сегмент и заметка клиента; каждая запись привязана к `organization_id`.
- `workspace_configurations`: текущая JSON-конфигурация рабочего пространства, номер версии и время изменения.
- Организация имеет связанные записи клиентов и конфигурацию; удаление организации удаляет связанные серверные данные.

При первой регистрации адреса, который совпадает с прежним `owner_email`, старые организации связываются с новой учётной записью, чтобы не потерять рабочие данные при переходе на auth.

Основные запросы:

| Метод и путь | Назначение |
| --- | --- |
| `POST /api/v1/auth/register` | Создать пользователя, выдать access JWT и refresh cookie |
| `POST /api/v1/auth/login` | Проверить пароль и создать сессию |
| `POST /api/v1/auth/refresh` | Отозвать старый refresh token и выдать новую пару |
| `GET /api/v1/auth/me` | Получить текущего пользователя по access JWT |
| `POST /api/v1/auth/logout` | Отозвать refresh token и удалить cookie |
| `POST /api/v1/organizations` | Создать организацию |
| `GET /api/v1/organizations` | Получить организации постранично |
| `GET /api/v1/organizations/{id}` | Получить организацию |
| `PATCH /api/v1/organizations/{id}` | Изменить настройки организации |
| `DELETE /api/v1/organizations/{id}` | Удалить организацию и связанные записи |
| `PUT /api/v1/organizations/{id}/workspace` | Проверить и сохранить JSON-конфигурацию, увеличить её версию |
| `GET /api/v1/organizations/{id}/workspace` | Получить актуальную конфигурацию рабочего пространства |
| `GET /api/v1/organizations/{id}/dashboard-summary` | Рассчитать число клиентов по статусам на сервере |
| `POST /api/v1/organizations/{id}/clients` | Добавить клиента |
| `GET /api/v1/organizations/{id}/clients` | Получить клиентов, поиск по имени, сегменту и контакту |
| `GET /api/v1/organizations/{id}/clients/{client_id}` | Получить карточку клиента |
| `PATCH /api/v1/organizations/{id}/clients/{client_id}` | Изменить поля или статус клиента |
| `DELETE /api/v1/organizations/{id}/clients/{client_id}` | Удалить клиента |

Ошибки валидации имеют статус 422, отсутствующие ресурсы — 404, повторный email владельца — 409. Успешное удаление возвращает 204.

Все маршруты `/organizations/...` защищены и доступны только владельцу. Публичными остаются регистрация, вход, обновление/выход сессии и health check.

## Проверки

Тестовая фикстура создаёт пользователя и передаёт Bearer access token. Тесты проверяют регистрацию, вход, refresh-token rotation, logout, tenant isolation и CRUD клиентов. Запуск из backend: pytest -q -p no:cacheprovider. Ручная демонстрация входа описана в docs/LAB4_DEFENSE.md, интеграции frontend/API — в docs/LAB5_DEFENSE.md.

## Клиентские маршруты лабораторной №5

Все маршруты требуют access token и проверяют принадлежность организации текущему пользователю.

| Метод и путь | Назначение |
| --- | --- |
| GET /api/v1/organizations/{id}/clients | Получить записи с пагинацией и поиском |
| POST /api/v1/organizations/{id}/clients | Создать клиента |
| GET /api/v1/organizations/{id}/clients/{client_id} | Получить карточку клиента |
| PATCH /api/v1/organizations/{id}/clients/{client_id} | Изменить поля клиента |
| DELETE /api/v1/organizations/{id}/clients/{client_id} | Удалить клиента |
