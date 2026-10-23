CREATE TABLE IF NOT EXISTS host_metrics (
    id CHAR(64) NOT NULL PRIMARY KEY,
    ts TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),
    cpu_percent DOUBLE,
    mem_percent DOUBLE,
    mem_total_kb BIGINT,
    mem_available_kb BIGINT,
    load1 DOUBLE,
    load5 DOUBLE,
    load15 DOUBLE,
    disk_percent DOUBLE,
    disk_total_bytes BIGINT,
    disk_used_bytes BIGINT,
    net_rx_bytes BIGINT,
    net_tx_bytes BIGINT,
    INDEX idx_host_ts (ts)
);

CREATE TABLE IF NOT EXISTS container_metrics (
    id CHAR(64) NOT NULL PRIMARY KEY,
    ts TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),
    container_id VARCHAR(128),
    cpu_percent DOUBLE,
    mem_usage_bytes BIGINT,
    mem_limit_bytes BIGINT,
    mem_percent DOUBLE,
    net_io BIGINT,
    block_io BIGINT,
    pids BIGINT,
    INDEX idx_cont_ts (ts),
    INDEX idx_cont_cid (container_id)
);

CREATE OR REPLACE VIEW metrics_index AS
SELECT id, ts,
       CONVERT('host' USING utf8mb4) AS source,
       CONVERT('' USING utf8mb4) AS container_id
FROM host_metrics
UNION ALL
SELECT id, ts,
       CONVERT('container' USING utf8mb4),
       CONVERT(container_id USING utf8mb4)
FROM container_metrics;
