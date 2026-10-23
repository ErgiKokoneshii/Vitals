#ifndef DB_WRITER_H
#define DB_WRITER_H

#include "docker_stats.h"
#include "proc_reader.h"

#include <mysql/mysql.h>

typedef struct {
    MYSQL *conn;
} db_t;

int db_connect(db_t *db);
int db_write_host(db_t *db, const host_metrics_t *m);
int db_write_containers(db_t *db, const docker_stat_t *rows, size_t n);
void db_close(db_t *db);

#endif
