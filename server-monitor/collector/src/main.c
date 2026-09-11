#include <stdio.h>
#include "proc_reader.h"

int read_it(void) 
{
    cpu_stat_t stat1;
    cpu_stat_t stat2;
    cpu_stat_t *ptr_array[2] = {&stat1, &stat2};
    int i = 0;
    while (ptr_array[i])
    {
        int result = read_cpu_stat(ptr_array[i]);
        if (result != 0) {
            printf("read_cpu_stat failed\n");
            return -1;
        }
        i++;
        sleep(10);
    }
    printf("user-diff=%llu nice-diff=%llu system-diff=%llu idle-diff=%llu iowait-diff=%llu irq-diff=%llu softirq-diff=%llu steal-diff=%llu\n", 
        (stat2.user - stat1.user), 
        (stat2.nice - stat1.nice), 
        (stat2.system - stat1.system), 
        (stat2.idle - stat1.idle), 
        (stat2.iowait - stat1.iowait), 
        (stat2.irq - stat1.irq), 
        (stat2.softirq - stat1.softirq), 
        (stat2.steal - stat1.steal));
    return 0;
}


int main(void) {
    int val = read_it();
    return val;
}