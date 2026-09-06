#include "proc_reader.h"

int read_cpu_stat(cpu_stat_t *out)
{
    FILE *fp = fopen("/proc/stat", "r");
    if (!fp)
    {
        perror("fopen /proc/stat");
        return (-1);
    }
    char stat_line[1024];
    while (!fgets(stat_line, sizeof(stat_line), fp))
    {
        // Process each line of CPU statistics
        if (feof(fp))
        {
            printf("\nEnd of file reached succesfully\n");
        }
        else if (ferror(fp))
        {
            perror("fgets");
        }
    }
    int res = sscanf(stat_line, "cpu %llu %llu %llu %llu %llu %llu %llu %llu",
            &out ->user, &out ->nice, &out ->system, &out ->idle,
            &out ->iowait, &out ->irq, &out ->softirq, &out ->steal);
    const char *params[] = {
        "user", "nice", "system", "idle",
        "iowait", "irq", "softirq", "steal"
    };
    if (res != 8)
    {
        fprintf(stderr, "Failed to parse CPU statistics: expected 8 values, got %d\n", res);
        for (int i = res - 1; i < 8; i++)
        {
            fprintf(stderr, "Missing value for %s\n", params[i]);
        }
        fclose(fp);
        return (-1);
    }
    fclose(fp);
    return (0);
}