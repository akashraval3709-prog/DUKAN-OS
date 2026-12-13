import os
import ssl
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

RAW_DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
DATABASE_URL = RAW_DATABASE_URL or "sqlite:///./dukanos_demo.db"

# Normalize mysql:// -> mysql+pymysql:// if pasted from TiDB dashboard
if DATABASE_URL.startswith("mysql://"):
    DATABASE_URL = DATABASE_URL.replace("mysql://", "mysql+pymysql://", 1)

IS_SQLITE = DATABASE_URL.startswith("sqlite")

connect_args = {}
engine_kwargs = {"pool_pre_ping": True}

if IS_SQLITE:
    connect_args = {"check_same_thread": False}
else:
    # Serverless MySQL / TiDB Cloud connection settings
    engine_kwargs["pool_recycle"] = 280
    use_ssl = os.getenv("TIDB_SSL", "true").lower() in ("1", "true", "yes")
    if use_ssl or "tidbcloud.com" in DATABASE_URL:
        ca_path = os.getenv("TIDB_SSL_CA", "").strip()
        if ca_path and os.path.exists(ca_path):
            connect_args["ssl"] = {"ca": ca_path}
        else:
            connect_args["ssl"] = ssl.create_default_context()

engine = create_engine(DATABASE_URL, connect_args=connect_args, **engine_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
