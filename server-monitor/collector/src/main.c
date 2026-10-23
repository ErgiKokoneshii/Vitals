#include "db_writer.h"
#include "docker_stats.h"
#include "proc_reader.h"
#include "utils.h"

#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

static volatile sig_atomic_t g_run = 1;

static void on_stop(int sig)
{
    (void)sig;
    g_run = 0;
}

int main(void)
{
    host_sample_t prev, cur;
    host_metrics_t metrics;
    docker_stat_t containers[64];
    size_t ncont = 0;
    db_t db = {0};
    int interval = atoi(env_or("SAMPLE_INTERVAL_SEC", "5"));
    int db_ok;

    if (interval < 1)
        interval = 5;

    signal(SIGINT, on_stop);
    signal(SIGTERM, on_stop);

    db_ok = db_connect(&db) == 0;
    if (!db_ok)
        fprintf(stderr, "continuing without database; metrics still printed\n");

    if (read_host_sample(&prev) != 0)
        return 1;
    sleep((unsigned)interval);

    while (g_run) {
        if (read_host_sample(&cur) != 0) {
            sleep((unsigned)interval);
            continue;
        }
        host_metrics_from_samples(&prev, &cur, &metrics);
        read_docker_stats(containers, 64, &ncont);

        printf("cpu=%.2f mem=%.2f load=%.2f disk=%.2f containers=%zu\n",
               metrics.cpu_percent, metrics.mem_percent, metrics.load1,
               metrics.disk_percent, ncont);

        if (!db_ok)
            db_ok = db_connect(&db) == 0;
        if (db_ok) {
            if (db_write_host(&db, &metrics) != 0
                || db_write_containers(&db, containers, ncont) != 0) {
                db_close(&db);
                db_ok = 0;
            }
        }
        prev = cur;
        sleep((unsigned)interval);
    }
    db_close(&db);
    return 0;
}
