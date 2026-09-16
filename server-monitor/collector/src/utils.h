#ifndef UTILs_H
#define UTILs_H

# if defined(_WIN32) || defined(_WIN64)
#   include <windows.h>
# else
#   include <unistd.h>
# endif

#include <stdio.h>
#include <sys/stat.h>
#include <errno.h>

int file_exists(const char *path);

#endif