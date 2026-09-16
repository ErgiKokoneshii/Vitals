#include "docker_stats.h"

group_version_t cgroup_select(void)
{
    group_version_t res;
    const char *controllers_path = "/sys/fs/cgroup/cgroup.controllers";
    if (file_exists(controllers_path) == 1)
        res = CGROUP_V2;
    else if (file_exists(controllers_path) == 0)
        res = CGROUP_V1;
    else
        res = UNKNOWN_CGROUP;
    return (res);
}

int read_docker_stats(docker_stat_t *out)
{
    group_version_t cgroup = cgroup_select();
    if (cgroup == CGROUP_V2)
    {
        return (1);
    }
    else if (cgroup == CGROUP_V2)
    {
        return (1);
    }
    return (0);
}