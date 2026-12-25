from ..db import query


def latest_host(limit):
    return query("SELECT * FROM host_metrics ORDER BY ts DESC LIMIT %s", (limit,))


def latest_containers(limit):
    return query("SELECT * FROM container_metrics ORDER BY ts DESC LIMIT %s", (limit,))


def latest_index(limit):
    return query("SELECT * FROM metrics_index ORDER BY ts DESC LIMIT %s", (limit,))


def find_by_id(metric_id):
    found = query("SELECT source FROM metrics_index WHERE id = %s", (metric_id,))
    if not found:
        return None
    table = "host_metrics" if found[0]["source"] == "host" else "container_metrics"
    rows = query(f"SELECT * FROM {table} WHERE id = %s", (metric_id,))
    if not rows:
        return None
    rows[0]["source"] = found[0]["source"]
    return rows[0]