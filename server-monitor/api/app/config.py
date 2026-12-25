import os

DB_CONFIG = {
    "host": os.environ.get("MYSQL_HOST", "127.0.0.1"),
    "port": int(os.environ.get("MYSQL_PORT", "3306")),
    "user": os.environ.get("MYSQL_USER", "vitals"),
    "password": os.environ.get("MYSQL_PASSWORD", "vitals"),
    "database": os.environ.get("MYSQL_DATABASE", "vitals"),
}
