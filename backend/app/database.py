import os
import ssl
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

RAW_DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
DATABASE_URL = RAW_DATABASE_URL or "sqlite:///./dukanos_demo.db"

# Normalize mysql:// or mariadb:// -> mysql+pymysql://
if DATABASE_URL.startswith("mysql://"):
    DATABASE_URL = DATABASE_URL.replace("mysql://", "mysql+pymysql://", 1)
elif DATABASE_URL.startswith("mariadb://"):
    DATABASE_URL = DATABASE_URL.replace("mariadb://", "mysql+pymysql://", 1)

IS_SQLITE = DATABASE_URL.startswith("sqlite")
IS_TIDB = "tidbcloud.com" in DATABASE_URL.lower()
DB_ENGINE_TYPE = "sqlite" if IS_SQLITE else ("tidb_mysql" if IS_TIDB else "hostinger_mysql")

connect_args = {}
engine_kwargs = {"pool_pre_ping": True}

if IS_SQLITE:
    connect_args = {"check_same_thread": False}
else:
    # Ensure full Gujarati + emoji UTF-8 support on Hostinger MySQL / MariaDB / TiDB
    connect_args["charset"] = "utf8mb4"
    engine_kwargs["pool_recycle"] = 280

    # TiDB Cloud mandates TLS; Hostinger shared MySQL typically uses plain 3306 unless DB_SSL=true
    db_ssl = os.getenv("DB_SSL", "").strip().lower()
    tidb_ssl = os.getenv("TIDB_SSL", "").strip().lower()
    use_ssl = (db_ssl in ("1", "true", "yes")) or (
        IS_TIDB and tidb_ssl != "false" and db_ssl != "false"
    )
    if use_ssl:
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
