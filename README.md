# Vitals

A self-built server monitor: a C collector reads host and container stats, stores them in MySQL, and (later) an API/dashboard will let you ask the machine about its own health.

## Layout

```
server-monitor/
  collector/     Linux metrics agent (this is the working core)
  api/           FastAPI skeleton (not wired yet)
  dashboard/     UI skeleton (not wired yet)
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

MySQL and the collector on a private bridge network (no host ports published):

```bash
cd server-monitor/collector
docker compose up --build
```

That samples the *container's* `/proc`, which is enough to prove inserts and hashed ids. To monitor the real host instead, run the collector with `--pid=host` and `--network=host` as below.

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

## Status

Collector loop, `/proc` reader, cgroup docker stats, and MySQL writer are in place. API, dashboard, and LLM “ask” routes are still empty stubs.
