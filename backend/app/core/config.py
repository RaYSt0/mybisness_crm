from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "MyBusiness CRM API"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+psycopg://crm_user:change_me@localhost:5432/mybusiness_crm"
    sql_echo: bool = False
    auth_jwt_secret: str = "local-development-only-change-this-secret"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    refresh_cookie_name: str = "flowbiz_refresh"
    refresh_cookie_secure: bool = False

    yookassa_shop_id: str = ""
    yookassa_secret_key: str = ""
    yookassa_organization_id: int | None = None
    yookassa_return_url: str = ""
    yookassa_test_mode: bool = True

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
