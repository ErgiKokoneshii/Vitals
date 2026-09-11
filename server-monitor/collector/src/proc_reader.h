# ifndef PROC_READER_H
# define PROC_READER_H
# include <stdio.h>

# if defined(_WIN32) || defined(_WIN64)
#   include <windows.h>
# else
#   include <unistd.h>
# endif

typedef struct  {
    unsigned long long user, nice, system, idle, iowait, irq, softirq, steal;
}   cpu_stat_t;

int read_cpu_stat(cpu_stat_t *out);

# endif