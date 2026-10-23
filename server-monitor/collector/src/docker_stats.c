#include "docker_stats.h"
#include "utils.h"

#include <dirent.h>
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#define PREV_CAP 128

typedef struct {
    char id[128];
    unsigned long long usage; /* microseconds */
    struct timespec ts;
    int used;
} prev_cpu_t;

static prev_cpu_t g_prev[PREV_CAP];

group_version_t cgroup_select(void)
{
    if (file_exists("/sys/fs/cgroup/cgroup.controllers") == 1)
        return CGROUP_V2;
    if (file_exists("/sys/fs/cgroup/memory") == 1)
        return CGROUP_V1;
    return UNKNOWN_CGROUP;
}

static unsigned long long now_us(void)
{
    struct timespec ts;

    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (unsigned long long)ts.tv_sec * 1000000ULL
         + (unsigned long long)ts.tv_nsec / 1000ULL;
}

static double cpu_delta_percent(const char *id, unsigned long long usage_us)
{
    int i;
    int slot = -1;
    unsigned long long now = now_us();
    double pct = 0.0;

    for (i = 0; i < PREV_CAP; i++) {
        if (g_prev[i].used && strcmp(g_prev[i].id, id) == 0) {
            unsigned long long wall;
            unsigned long long then = (unsigned long long)g_prev[i].ts.tv_sec * 1000000ULL
                                    + (unsigned long long)g_prev[i].ts.tv_nsec / 1000ULL;
            wall = now - then;
            if (wall > 0 && usage_us >= g_prev[i].usage)
                pct = 100.0 * (double)(usage_us - g_prev[i].usage) / (double)wall;
            slot = i;
            break;
        }
        if (slot < 0 && !g_prev[i].used)
            slot = i;
    }
    if (slot < 0)
        slot = 0;
    strncpy(g_prev[slot].id, id, sizeof(g_prev[slot].id) - 1);
    g_prev[slot].id[sizeof(g_prev[slot].id) - 1] = '\0';
    g_prev[slot].usage = usage_us;
    clock_gettime(CLOCK_MONOTONIC, &g_prev[slot].ts);
    g_prev[slot].used = 1;
    return pct;
}

static unsigned long long parse_usage_usec(const char *path)
{
    FILE *fp;
    char line[256];
    unsigned long long v = 0;

    fp = fopen(path, "r");
    if (!fp)
        return 0;
    while (fgets(line, sizeof(line), fp)) {
        if (sscanf(line, "usage_usec %llu", &v) == 1)
            break;
    }
    fclose(fp);
    return v;
}

static unsigned long long parse_io_stat(const char *path)
{
    FILE *fp;
    char line[512];
    unsigned long long sum = 0, r = 0, w = 0;

    fp = fopen(path, "r");
    if (!fp)
        return 0;
    while (fgets(line, sizeof(line), fp)) {
        r = 0;
        w = 0;
        if (sscanf(line, "%*s rbytes=%llu wbytes=%llu", &r, &w) >= 1)
            sum += r + w;
    }
    fclose(fp);
    return sum;
}

static int read_mem_max(const char *path, unsigned long long *out)
{
    char buf[64];

    if (read_first_line(path, buf, sizeof(buf)) != 0)
        return -1;
    if (strcmp(buf, "max") == 0) {
        *out = 0;
        return 0;
    }
    return sscanf(buf, "%llu", out) == 1 ? 0 : -1;
}

static void strip_scope(char *id)
{
    char *p = strstr(id, ".scope");

    if (p)
        *p = '\0';
    if (strncmp(id, "docker-", 7) == 0)
        memmove(id, id + 7, strlen(id + 7) + 1);
}

static int fill_v2(const char *dir, const char *name, docker_stat_t *st)
{
    char path[512];
    unsigned long long usage = 0;

    memset(st, 0, sizeof(*st));
    strncpy(st->container_id, name, sizeof(st->container_id) - 1);
    strip_scope(st->container_id);

    snprintf(path, sizeof(path), "%s/memory.current", dir);
    read_ull_file(path, &st->mem_usage);
    snprintf(path, sizeof(path), "%s/memory.max", dir);
    read_mem_max(path, &st->mem_limit);
    if (st->mem_limit > 0)
        st->mem_percent = 100.0 * (double)st->mem_usage / (double)st->mem_limit;

    snprintf(path, sizeof(path), "%s/cpu.stat", dir);
    usage = parse_usage_usec(path);
    st->cpu_percent = cpu_delta_percent(st->container_id, usage);

    snprintf(path, sizeof(path), "%s/io.stat", dir);
    st->block_io = parse_io_stat(path);

    snprintf(path, sizeof(path), "%s/pids.current", dir);
    read_ull_file(path, &st->pids);
    return 0;
}

static int fill_v1(const char *id, docker_stat_t *st)
{
    char path[512];
    unsigned long long ns = 0;

    memset(st, 0, sizeof(*st));
    strncpy(st->container_id, id, sizeof(st->container_id) - 1);

    snprintf(path, sizeof(path), "/sys/fs/cgroup/memory/docker/%s/memory.usage_in_bytes", id);
    read_ull_file(path, &st->mem_usage);
    snprintf(path, sizeof(path), "/sys/fs/cgroup/memory/docker/%s/memory.limit_in_bytes", id);
    read_ull_file(path, &st->mem_limit);
    if (st->mem_limit > 0 && st->mem_limit < (1ULL << 60))
        st->mem_percent = 100.0 * (double)st->mem_usage / (double)st->mem_limit;
    else
        st->mem_limit = 0;

    snprintf(path, sizeof(path), "/sys/fs/cgroup/cpuacct/docker/%s/cpuacct.usage", id);
    read_ull_file(path, &ns);
    st->cpu_percent = cpu_delta_percent(st->container_id, ns / 1000ULL);

    snprintf(path, sizeof(path), "/sys/fs/cgroup/pids/docker/%s/pids.current", id);
    read_ull_file(path, &st->pids);
    return 0;
}

static int scan_dir(const char *path, int v2, int docker_prefix,
                    docker_stat_t *out, size_t cap, size_t *count)
{
    DIR *d = opendir(path);
    struct dirent *ent;

    if (!d)
        return 0;
    while ((ent = readdir(d)) != NULL && *count < cap) {
        char full[512];

        if (ent->d_name[0] == '.')
            continue;
        if (docker_prefix && strncmp(ent->d_name, "docker-", 7) != 0)
            continue;
        snprintf(full, sizeof(full), "%s/%s", path, ent->d_name);
        if (file_exists(full) != 1)
            continue;
        if (v2)
            fill_v2(full, ent->d_name, &out[*count]);
        else
            fill_v1(ent->d_name, &out[*count]);
        (*count)++;
    }
    closedir(d);
    return 0;
}

int read_docker_stats(docker_stat_t *out, size_t cap, size_t *count)
{
    group_version_t cg;

    if (!out || !count || cap == 0)
        return -1;
    *count = 0;
    cg = cgroup_select();
    if (cg == CGROUP_V2) {
        scan_dir("/sys/fs/cgroup/system.slice", 1, 1, out, cap, count);
        if (*count == 0)
            scan_dir("/sys/fs/cgroup/docker", 1, 0, out, cap, count);
        return 0;
    }
    if (cg == CGROUP_V1)
        scan_dir("/sys/fs/cgroup/memory/docker", 0, 0, out, cap, count);
    return 0;
}
