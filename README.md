# Vitals

Vitals is a self-built server monitor. A C program samples the machine, MySQL stores each sample under a hashed id, and a small HTTP API reads those rows back. There is no dashboard and no LLM question layer yet.

## Where it is now

The collector is the working core. It runs on Linux (or inside Docker) and, every few seconds, reads CPU, memory, load, root disk, and network counters from `/proc` and `statvfs`. CPU percent comes from the difference between two `/proc/stat` samples, not from a single snapshot. Container stats come from cgroup v1 or v2 files, not from a `docker stats` subprocess. If MySQL is down, sampling and the one-line log continue, and the database connection is retried.

Each inserted row gets a 64-character SHA-256 hex primary key. `host_metrics` and `container_metrics` do not share an auto-increment sequence, so an id from one table can be stored in another table or looked up through the `metrics_index` view without colliding with `1, 2, 3` from a different table.

The API is a read path over those tables: recent host rows, recent container rows, the combined index, and one row by hashed id. It does not collect metrics itself.

What you see in the isolated Compose lab is the **container's** `/proc`, not Windows Task Manager. Container rows stay empty there because that network has no host cgroup tree. A live host reading needs `--pid=host` on Linux.

## Layout

```
server-monitor/
  collector/     C agent, schema, collector-only Compose
  api/           FastAPI reader for the metric tables
```

The collector is Linux-only (`/proc`, cgroups). On Windows, run it in Docker or a Linux VM.

## Collector

Reads:

- CPU% from two `/proc/stat` samples (idle + iowait vs total)
- Memory from `/proc/meminfo` (`MemAvailable`)
- Load from `/proc/loadavg`
- Root disk from `statvfs("/")`
- Network counters from `/proc/net/dev` (skips `lo`)
- Docker containers from cgroup v1 or v2 (no `docker stats` subprocess)

Writes rows to `host_metrics` and `container_metrics`. Primary keys are SHA-256 hex hashes (`CHAR(64)`), not auto-increment integers, so the same `id` can be referenced from other tables or `metrics_index` without colliding. Tables and the view are created on connect. See `server-monitor/collector/schema.sql`.

### Build (Linux)

```bash
cd server-monitor/collector
sudo apt-get install gcc make default-libmysqlclient-dev
make
./server-monitor
```

### Isolated test stack

MySQL, the collector, and the API. Only the API is published, on port 8080:

```bash
cd server-monitor
docker compose up --build
```

```bash
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/metrics/host?limit=5
```

That samples the *container's* `/proc`, which is enough to prove inserts, hashed ids, and the read API. To monitor the real host instead, run the collector with `--pid=host` and `--network=host` as below.

Collector-only (no API) is still `server-monitor/collector`: `docker compose up --build`.

### Docker (host metrics)

```bash
docker build -t vitals-collector server-monitor/collector
docker run --rm --pid=host --network=host \
  -v /sys/fs/cgroup:/sys/fs/cgroup:ro \
  -e MYSQL_HOST=127.0.0.1 \
  -e MYSQL_USER=vitals \
  -e MYSQL_PASSWORD=vitals \
  -e MYSQL_DATABASE=vitals \
  vitals-collector
```

### Environment

| Variable | Default |
|---|---|
| `MYSQL_HOST` | `127.0.0.1` |
| `MYSQL_PORT` | `3306` |
| `MYSQL_USER` | `vitals` |
| `MYSQL_PASSWORD` | `vitals` |
| `MYSQL_DATABASE` | `vitals` |
| `SAMPLE_INTERVAL_SEC` | `5` |

If MySQL is down, the agent still samples and prints a one-line summary, then retries the connection.

## API

| Method | Path | |
|---|---|---|
| GET | `/health` | database reachable |
| GET | `/metrics/host?limit=20` | newest host samples |
| GET | `/metrics/containers?limit=20` | newest container samples |
| GET | `/metrics/index?limit=20` | both tables, id + source |
| GET | `/metrics/{id}` | one row by hashed id |

## Status

Collector, hashed schema, and read API are in place. Dashboard and the plain-English “ask” layer are not started.
