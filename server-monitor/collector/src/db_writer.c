#include "db_writer.h"
#include "utils.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int run(db_t *db, const char *sql)
{
    if (mysql_query(db->conn, sql) != 0) {
        fprintf(stderr, "mysql: %s\n", mysql_error(db->conn));
        return -1;
    }
    return 0;
}

int db_connect(db_t *db)
{
    const char *host = env_or("MYSQL_HOST", "127.0.0.1");
    const char *user = env_or("MYSQL_USER", "vitals");
    const char *pass = env_or("MYSQL_PASSWORD", "vitals");
    const char *name = env_or("MYSQL_DATABASE", "vitals");
    unsigned int port = (unsigned int)atoi(env_or("MYSQL_PORT", "3306"));

    if (!db)
        return -1;
    db->conn = mysql_init(NULL);
    if (!db->conn)
        return -1;
    if (!mysql_real_connect(db->conn, host, user, pass, name, port, NULL, 0)) {
        fprintf(stderr, "mysql connect: %s\n", mysql_error(db->conn));
        mysql_close(db->conn);
        db->conn = NULL;
        return -1;
    }
    if (run(db,
            "CREATE TABLE IF NOT EXISTS host_metrics ("
            "id CHAR(64) NOT NULL PRIMARY KEY,"
            "ts TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),"
            "cpu_percent DOUBLE, mem_percent DOUBLE,"
            "mem_total_kb BIGINT, mem_available_kb BIGINT,"
            "load1 DOUBLE, load5 DOUBLE, load15 DOUBLE,"
            "disk_percent DOUBLE, disk_total_bytes BIGINT, disk_used_bytes BIGINT,"
            "net_rx_bytes BIGINT, net_tx_bytes BIGINT,"
            "INDEX idx_host_ts (ts)"
            ")") != 0)
        return -1;
    if (run(db,
            "CREATE TABLE IF NOT EXISTS container_metrics ("
            "id CHAR(64) NOT NULL PRIMARY KEY,"
            "ts TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),"
            "container_id VARCHAR(128),"
            "cpu_percent DOUBLE, mem_usage_bytes BIGINT, mem_limit_bytes BIGINT,"
            "mem_percent DOUBLE, net_io BIGINT, block_io BIGINT, pids BIGINT,"
            "INDEX idx_cont_ts (ts), INDEX idx_cont_cid (container_id)"
            ")") != 0)
        return -1;
    if (run(db,
            "CREATE OR REPLACE VIEW metrics_index AS "
            "SELECT id, ts, CONVERT('host' USING utf8mb4) AS source, "
            "CONVERT('' USING utf8mb4) AS container_id "
            "FROM host_metrics "
            "UNION ALL "
            "SELECT id, ts, CONVERT('container' USING utf8mb4), "
            "CONVERT(container_id USING utf8mb4) "
            "FROM container_metrics") != 0)
        fprintf(stderr, "metrics_index view skipped\n");
    return 0;
}

int db_write_host(db_t *db, const host_metrics_t *m)
{
    char sql[1536];
    char id[METRIC_ID_LEN + 1];

    if (!db || !db->conn || !m)
        return -1;
    if (hashed_id(id, "host_metrics", m, sizeof(*m)) != 0)
        return -1;
    snprintf(sql, sizeof(sql),
             "INSERT INTO host_metrics (id, cpu_percent, mem_percent, mem_total_kb,"
             " mem_available_kb, load1, load5, load15, disk_percent,"
             " disk_total_bytes, disk_used_bytes, net_rx_bytes, net_tx_bytes)"
             " VALUES ('%s', %.4f, %.4f, %llu, %llu, %.4f, %.4f, %.4f, %.4f,"
             " %llu, %llu, %llu, %llu)",
             id, m->cpu_percent, m->mem_percent, m->mem_total_kb, m->mem_available_kb,
             m->load1, m->load5, m->load15, m->disk_percent,
             m->disk_total_bytes, m->disk_used_bytes,
             m->net_rx_bytes, m->net_tx_bytes);
    return run(db, sql);
}

int db_write_containers(db_t *db, const docker_stat_t *rows, size_t n)
{
    size_t i;
    char sql[1536];
    char cid[256];
    char id[METRIC_ID_LEN + 1];

    if (!db || !db->conn)
        return -1;
    for (i = 0; i < n; i++) {
        mysql_real_escape_string(db->conn, cid, rows[i].container_id,
                                 (unsigned long)strlen(rows[i].container_id));
        if (hashed_id(id, "container_metrics", &rows[i], sizeof(rows[i])) != 0)
            return -1;
        snprintf(sql, sizeof(sql),
                 "INSERT INTO container_metrics (id, container_id, cpu_percent,"
                 " mem_usage_bytes, mem_limit_bytes, mem_percent, net_io,"
                 " block_io, pids) VALUES ('%s', '%s', %.4f, %llu, %llu, %.4f, %llu, %llu, %llu)",
                 id, cid, rows[i].cpu_percent, rows[i].mem_usage, rows[i].mem_limit,
                 rows[i].mem_percent, rows[i].net_io, rows[i].block_io, rows[i].pids);
        if (run(db, sql) != 0)
            return -1;
    }
    return 0;
}

void db_close(db_t *db)
{
    if (db && db->conn) {
        mysql_close(db->conn);
        db->conn = NULL;
    }
}
