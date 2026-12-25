from datetime import datetime

import pymysql
from pymysql.cursors import DictCursor

from .config import DB_CONFIG


def connect():
    return pymysql.connect(
        **DB_CONFIG,
        cursorclass=DictCursor,
        connect_timeout=5,
    )


def query(sql, args=()):
    conn = connect()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, args)
            rows = cur.fetchall()
    finally:
        conn.close()
    for row in rows:
        for key, value in row.items():
            if isinstance(value, datetime):
                row[key] = value.isoformat(sep=" ")
    return rows
