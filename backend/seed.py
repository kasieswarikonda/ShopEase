"""Create tables and seed initial data.

Run from the backend folder:
    python seed.py
"""
from database import SessionLocal, init_db
from services.seed_service import seed_database


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        seed_database(db)
        print("Database is ready. Seed data is present (existing data is never overwritten).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
