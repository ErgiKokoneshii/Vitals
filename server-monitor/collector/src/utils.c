#include "utils.h"

int file_exists(const char *path)
{
    struct stat buffer;
    if (stat(path, &buffer) == 0)
    {
        return (1); //file exists
    }
    else if (errno == ENOENT) //file does not exist
    {
        return (0);
    }
    //any other type of error be it lack of permissions returns -1
    return (-1);
}
