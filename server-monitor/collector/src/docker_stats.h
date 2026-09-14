#ifndef DOCKER_STATS_H
#define DOCKER_STATS_H

#include <unistd.h>


typedef struct  {
    unsigned long long cont_id, cont_name, mem_usage_limit, mem_percocet, net_io, block_io, pids;
}   docker_stat_t;

#endif