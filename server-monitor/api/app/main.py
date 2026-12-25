import os
from datetime import datetime

import pymysql
from fastapi import FastAPI, HTTPException, Query
from pymysql.cursors import DictCursor

app = FastAPI(title="Vitals", version="0.1.0")


def connect():
    return pymysql.connect(
        host=os.environ.get("MYSQL_HOST", "127.0.0.1"),
        port=int(os.environ.get("MYSQL_PORT", "3306")),
        user=os.environ.get("MYSQL_USER", "vitals"),
        password=os.environ.get("MYSQL_PASSWORD", "vitals"),
        database=os.environ.get("MYSQL_DATABASE", "vitals"),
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


@app.get("/health")
def health():
    try:
        query("SELECT 1 AS ok")
    except pymysql.MySQLError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "ok"}


@app.get("/metrics/host")
def host_metrics(limit: int = Query(20, ge=1, le=200)):
    return query(
        "SELECT * FROM host_metrics ORDER BY ts DESC LIMIT %s",
        (limit,),
    )


@app.get("/metrics/containers")
def container_metrics(limit: int = Query(20, ge=1, le=200)):
    return query(
        "SELECT * FROM container_metrics ORDER BY ts DESC LIMIT %s",
        (limit,),
    )


@app.get("/metrics/index")
def metrics_index(limit: int = Query(20, ge=1, le=200)):
    return query(
        "SELECT * FROM metrics_index ORDER BY ts DESC LIMIT %s",
        (limit,),
    )


@app.get("/metrics/{metric_id}")
def metric_by_id(metric_id: str):
    found = query(
        "SELECT source FROM metrics_index WHERE id = %s",
        (metric_id,),
    )
    if not found:
        raise HTTPException(status_code=404, detail="metric id not found")
    table = "host_metrics" if found[0]["source"] == "host" else "container_metrics"
    rows = query(f"SELECT * FROM {table} WHERE id = %s", (metric_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="metric id not found")
    rows[0]["source"] = found[0]["source"]
    return rows[0]
