#include "proc_reader.h"

#include <stdio.h>
#include <string.h>
#include <sys/statvfs.h>

static unsigned long long cpu_total(const cpu_stat_t *s)
{
    return s->user + s->nice + s->system + s->idle
         + s->iowait + s->irq + s->softirq + s->steal;
}

static unsigned long long cpu_idle(const cpu_stat_t *s)
{
    return s->idle + s->iowait;
}

int read_cpu_stat(cpu_stat_t *out)
{
    FILE *fp;
    char line[256];
    int res;

    if (!out)
        return -1;
    memset(out, 0, sizeof(*out));

    fp = fopen("/proc/stat", "r");
    if (!fp) {
        perror("fopen /proc/stat");
        return -1;
    }
    /* Aggregate line is always first. One fgets — do not loop on !fgets. */
    if (!fgets(line, sizeof(line), fp)) {
        perror("fgets /proc/stat");
        fclose(fp);
        return -1;
    }
    fclose(fp);

    res = sscanf(line, "cpu %llu %llu %llu %llu %llu %llu %llu %llu",
                 &out->user, &out->nice, &out->system, &out->idle,
                 &out->iowait, &out->irq, &out->softirq, &out->steal);
    if (res < 4) {
        fprintf(stderr, "Failed to parse /proc/stat cpu line (got %d fields)\n", res);
        return -1;
    }
    return 0;
}

static int read_meminfo(host_sample_t *out)
{
    FILE *fp;
    char key[64];
    unsigned long long val;
    char unit[32];

    fp = fopen("/proc/meminfo", "r");
    if (!fp) {
        perror("fopen /proc/meminfo");
        return -1;
    }
    while (fscanf(fp, "%63s %llu %31s", key, &val, unit) == 3) {
        if (strcmp(key, "MemTotal:") == 0)
            out->mem_total_kb = val;
        else if (strcmp(key, "MemAvailable:") == 0)
            out->mem_available_kb = val;
    }
    fclose(fp);
    if (out->mem_total_kb == 0)
        return -1;
    return 0;
}

static int read_loadavg(host_sample_t *out)
{
    FILE *fp = fopen("/proc/loadavg", "r");

    if (!fp) {
        perror("fopen /proc/loadavg");
        return -1;
    }
    if (fscanf(fp, "%lf %lf %lf", &out->load1, &out->load5, &out->load15) != 3) {
        fclose(fp);
        return -1;
    }
    fclose(fp);
    return 0;
}

static int read_disk(host_sample_t *out)
{
    struct statvfs st;

    if (statvfs("/", &st) != 0) {
        perror("statvfs /");
        return -1;
    }
    out->disk_total_bytes = (unsigned long long)st.f_blocks * st.f_frsize;
    out->disk_used_bytes = (unsigned long long)(st.f_blocks - st.f_bfree) * st.f_frsize;
    return 0;
}

static int read_net(host_sample_t *out)
{
    FILE *fp;
    char line[512];
    char iface[32];
    unsigned long long rx, tx, dummy;

    fp = fopen("/proc/net/dev", "r");
    if (!fp) {
        perror("fopen /proc/net/dev");
        return -1;
    }
    /* skip two header lines */
    if (!fgets(line, sizeof(line), fp) || !fgets(line, sizeof(line), fp)) {
        fclose(fp);
        return -1;
    }
    out->net_rx_bytes = 0;
    out->net_tx_bytes = 0;
    while (fgets(line, sizeof(line), fp)) {
        if (sscanf(line,
                   " %31[^:]: %llu %llu %llu %llu %llu %llu %llu %llu %llu",
                   iface, &rx, &dummy, &dummy, &dummy, &dummy, &dummy, &dummy,
                   &dummy, &tx) < 10)
            continue;
        if (strcmp(iface, "lo") == 0)
            continue;
        out->net_rx_bytes += rx;
        out->net_tx_bytes += tx;
    }
    fclose(fp);
    return 0;
}

int read_host_sample(host_sample_t *out)
{
    if (!out)
        return -1;
    memset(out, 0, sizeof(*out));
    if (read_cpu_stat(&out->cpu) != 0)
        return -1;
    if (read_meminfo(out) != 0)
        return -1;
    if (read_loadavg(out) != 0)
        return -1;
    if (read_disk(out) != 0)
        return -1;
    if (read_net(out) != 0)
        return -1;
    return 0;
}

void host_metrics_from_samples(const host_sample_t *prev,
                               const host_sample_t *cur,
                               host_metrics_t *out)
{
    unsigned long long dt;
    unsigned long long di;

    memset(out, 0, sizeof(*out));
    dt = cpu_total(&cur->cpu) - cpu_total(&prev->cpu);
    di = cpu_idle(&cur->cpu) - cpu_idle(&prev->cpu);
    out->cpu_percent = (dt == 0) ? 0.0 : 100.0 * (1.0 - (double)di / (double)dt);

    out->mem_total_kb = cur->mem_total_kb;
    out->mem_available_kb = cur->mem_available_kb;
    out->mem_percent = (cur->mem_total_kb == 0)
        ? 0.0
        : 100.0 * (1.0 - (double)cur->mem_available_kb / (double)cur->mem_total_kb);

    out->load1 = cur->load1;
    out->load5 = cur->load5;
    out->load15 = cur->load15;
    out->disk_total_bytes = cur->disk_total_bytes;
    out->disk_used_bytes = cur->disk_used_bytes;
    out->disk_percent = (cur->disk_total_bytes == 0)
        ? 0.0
        : 100.0 * (double)cur->disk_used_bytes / (double)cur->disk_total_bytes;
    out->net_rx_bytes = cur->net_rx_bytes;
    out->net_tx_bytes = cur->net_tx_bytes;
}
