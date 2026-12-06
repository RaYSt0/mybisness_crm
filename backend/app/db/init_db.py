from app.db.base import Base
from sqlalchemy import inspect, text

from app.db.session import engine
from app import models  # noqa: F401  Register models before reading metadata.


def create_db_and_tables() -> None:
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "postgresql":
        inspector = inspect(engine)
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
