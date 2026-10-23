#ifndef UTILS_H
#define UTILS_H

#include <errno.h>
#include <stdio.h>
#include <sys/stat.h>
#include <unistd.h>

#define METRIC_ID_LEN 64

int file_exists(const char *path);
int read_ull_file(const char *path, unsigned long long *out);
int read_first_line(const char *path, char *buf, size_t buflen);
const char *env_or(const char *key, const char *fallback);
int hashed_id(char out[METRIC_ID_LEN + 1], const char *kind,
              const void *payload, size_t payload_len);

#endif
