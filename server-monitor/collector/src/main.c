#include <stdio.h>
#include "proc_reader.h"

int main(void) {
    cpu_stat_t stat;
    int result = read_cpu_stat(&stat);
    if (result != 0) {
        printf("read_cpu_stat failed\n");
        return 1;
    }
    printf("user=%llu nice=%llu system=%llu idle=%llu iowait=%llu irq=%llu softirq=%llu steal=%llu\n", stat.user, stat.nice, stat.system, stat.idle, stat.iowait, stat.irq, stat.softirq, stat.steal);
    return 0;
}