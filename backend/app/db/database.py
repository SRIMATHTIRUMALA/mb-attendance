import logging
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

logger = logging.getLogger(__name__)

# Engine configuration
db_url = settings.DATABASE_URL
connect_args = {}

if db_url.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
elif "postgresql" in db_url:
    # If psycopg2 is specified or default, check if psycopg2 is blocked by Windows Application Control
    if "postgresql+psycopg2" in db_url or db_url.startswith("postgresql://"):
        try:
            import psycopg2
        except (ImportError, Exception):
            logger.warning("psycopg2 binary blocked by Windows Application Control. Falling back to pure-Python pg8000 driver.")
            if "postgresql+psycopg2://" in db_url:
                db_url = db_url.replace("postgresql+psycopg2://", "postgresql+pg8000://")
            elif db_url.startswith("postgresql://"):
                db_url = db_url.replace("postgresql://", "postgresql+pg8000://", 1)
            # Remove sslmode query param if present for pg8000
            db_url = db_url.replace("?sslmode=require", "").replace("&sslmode=require", "")

engine = create_engine(
    db_url,
    connect_args=connect_args,
    pool_pre_ping=True
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

