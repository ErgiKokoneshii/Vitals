#include <stdio.h>
#include "proc_reader.h"

int read_it(void) 
{
    cpu_stat_t stat1;
    int result = read_cpu_stat(&stat1);
        if (result != 0) {
            printf("read_cpu_stat failed\n");
            return -1;
        }
    printf("user-diff=%llu nice-diff=%llu system-diff=%llu idle-diff=%llu iowait-diff=%llu irq-diff=%llu softirq-diff=%llu steal-diff=%llu\n", 
        (stat1.user), 
        (stat1.nice), 
        (stat1.system), 
        (stat1.idle), 
        (stat1.iowait), 
        (stat1.irq), 
        (stat1.softirq), 
        (stat1.steal));
    return 0;
}


int main(void) {
    int val = read_it();
    return val;
}