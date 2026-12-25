import pymysql
from fastapi import FastAPI, HTTPException

from .db import query
from .routes import metrics

app = FastAPI(title="Vitals", version="0.1.0")
app.include_router(metrics.router)


@app.get("/health")
def health():
    try:
        query("SELECT 1 AS ok")
    except pymysql.MySQLError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "ok"}