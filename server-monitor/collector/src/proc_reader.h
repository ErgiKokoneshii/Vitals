#ifndef PROC_READER_H
#define PROC_READER_H

typedef struct {
    unsigned long long user, nice, system, idle, iowait, irq, softirq, steal;
} cpu_stat_t;

typedef struct {
    cpu_stat_t cpu;
    unsigned long long mem_total_kb;
    unsigned long long mem_available_kb;
    double load1, load5, load15;
    unsigned long long disk_total_bytes;
    unsigned long long disk_used_bytes;
    unsigned long long net_rx_bytes;
    unsigned long long net_tx_bytes;
} host_sample_t;

typedef struct {
    double cpu_percent;
    double mem_percent;
    unsigned long long mem_total_kb;
    unsigned long long mem_available_kb;
    double load1, load5, load15;
    double disk_percent;
    unsigned long long disk_total_bytes;
    unsigned long long disk_used_bytes;
    unsigned long long net_rx_bytes;
    unsigned long long net_tx_bytes;
} host_metrics_t;

int read_cpu_stat(cpu_stat_t *out);
int read_host_sample(host_sample_t *out);
void host_metrics_from_samples(const host_sample_t *prev,
                               const host_sample_t *cur,
                               host_metrics_t *out);

#endif
