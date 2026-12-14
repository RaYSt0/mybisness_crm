from app.db.base import Base
from sqlalchemy import inspect, text

from app.db.session import engine
from app import models  # noqa: F401  Register models before reading metadata.


def create_db_and_tables() -> None:
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "postgresql":
        inspector = inspect(engine)
        if not any(column["name"] == "custom_fields" for column in inspector.get_columns("clients")):
            with engine.begin() as connection:
                connection.execute(text("ALTER TABLE clients ADD COLUMN IF NOT EXISTS custom_fields JSON"))
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE workspace_members ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'teacher'"))
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false"))
            connection.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0"))
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE workspace_members ADD COLUMN IF NOT EXISTS visible_sections JSON"))
        columns = {column["name"] for column in inspector.get_columns("organizations")}
        if "owner_user_id" not in columns:
            with engine.begin() as connection:
                connection.execute(text(
                    "ALTER TABLE organizations ADD COLUMN owner_user_id INTEGER "
                    "REFERENCES users(id) ON DELETE SET NULL"
                ))
        inspector = inspect(engine)
        for constraint in inspector.get_unique_constraints("organizations"):
            if constraint.get("column_names") == ["owner_email"] and constraint.get("name"):
                with engine.begin() as connection:
                    connection.execute(text(
                        f'ALTER TABLE organizations DROP CONSTRAINT "{constraint["name"]}"'
                    ))
        inspector = inspect(engine)
        preparer = engine.dialect.identifier_preparer
        for index in inspector.get_indexes("organizations"):
            if index.get("unique") and index.get("column_names") == ["owner_email"]:
                with engine.begin() as connection:
                    connection.execute(text(f"DROP INDEX IF EXISTS {preparer.quote(index['name'])}"))
        indexes = inspect(engine).get_indexes("organizations")
        indexed_columns = {tuple(index.get("column_names") or ()) for index in indexes}
        with engine.begin() as connection:
            if ("owner_user_id",) not in indexed_columns:
                connection.execute(text("CREATE INDEX IF NOT EXISTS ix_organizations_owner_user_id ON organizations (owner_user_id)"))
            if ("owner_email",) not in indexed_columns:
                connection.execute(text("CREATE INDEX IF NOT EXISTS ix_organizations_owner_email ON organizations (owner_email)"))
