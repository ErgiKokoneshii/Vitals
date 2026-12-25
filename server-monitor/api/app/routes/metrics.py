from fastapi import APIRouter, HTTPException, Query

from ..services import metrics_service

router = APIRouter(prefix="/metrics")


@router.get("/host")
def host_metrics(limit: int = Query(20, ge=1, le=200)):
    return metrics_service.latest_host(limit)


@router.get("/containers")
def container_metrics(limit: int = Query(20, ge=1, le=200)):
    return metrics_service.latest_containers(limit)


@router.get("/index")
def metrics_index(limit: int = Query(20, ge=1, le=200)):
    return metrics_service.latest_index(limit)


@router.get("/{metric_id}")
def metric_by_id(metric_id: str):
    row = metrics_service.find_by_id(metric_id)
    if row is None:
        raise HTTPException(status_code=404, detail="metric id not found")
    return row