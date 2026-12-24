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
engine_kwargs = {}

if IS_SQLITE:
    DB_SSL_ENABLED = False
    connect_args = {"check_same_thread": False}
    engine_kwargs["pool_pre_ping"] = True
else:
    # Ensure full Gujarati + emoji UTF-8 support on Hostinger MySQL / MariaDB / TiDB
    connect_args["charset"] = "utf8mb4"
    connect_args["connect_timeout"] = 10
    # Avoid pool_pre_ping SELECT 1 on every request over high-latency remote MySQL; recycle every 90s instead.
    engine_kwargs["pool_pre_ping"] = False
    engine_kwargs["pool_recycle"] = 90
    engine_kwargs["pool_size"] = 5
    engine_kwargs["max_overflow"] = 10

    # TiDB Cloud mandates TLS; Hostinger remote MySQL enables TLS when DB_SSL=true
    db_ssl = os.getenv("DB_SSL", "").strip().lower()
    tidb_ssl = os.getenv("TIDB_SSL", "").strip().lower()
    use_ssl = (db_ssl in ("1", "true", "yes", "require")) or (
        IS_TIDB and tidb_ssl != "false" and db_ssl not in ("false", "0", "no")
    )
    DB_SSL_ENABLED = use_ssl
    if use_ssl:
        ca_path = (os.getenv("DB_SSL_CA") or os.getenv("TIDB_SSL_CA") or "").strip()
        if ca_path and os.path.exists(ca_path):
            ctx = ssl.create_default_context(cafile=ca_path)
        else:
            ctx = ssl.create_default_context()
        if os.getenv("DB_SSL_VERIFY", "true").strip().lower() == "false":
            # Optional compatibility for shared hosts without a hostname-matching MySQL cert (still TLS-encrypted)
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
        connect_args["ssl"] = ctx

engine = create_engine(DATABASE_URL, connect_args=connect_args, **engine_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, expire_on_commit=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
