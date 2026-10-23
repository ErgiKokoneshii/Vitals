#ifndef DOCKER_STATS_H
#define DOCKER_STATS_H

#include <stddef.h>

typedef enum {
    CGROUP_V1,
    CGROUP_V2,
    UNKNOWN_CGROUP
} group_version_t;

typedef struct {
    char container_id[128];
    unsigned long long mem_usage;
    unsigned long long mem_limit;
    double mem_percent;
    double cpu_percent;
    unsigned long long net_io;
    unsigned long long block_io;
    unsigned long long pids;
} docker_stat_t;

group_version_t cgroup_select(void);
int read_docker_stats(docker_stat_t *out, size_t cap, size_t *count);

#endif
