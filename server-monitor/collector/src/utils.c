#include "utils.h"
#include "sha256.h"

#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

int file_exists(const char *path)
{
    struct stat buffer;

    if (!path)
        return -1;
    if (stat(path, &buffer) == 0)
        return 1;
    if (errno == ENOENT)
        return 0;
    return -1;
}

int read_ull_file(const char *path, unsigned long long *out)
{
    FILE *fp;
    int n;

    if (!path || !out)
        return -1;
    fp = fopen(path, "r");
    if (!fp)
        return -1;
    n = fscanf(fp, "%llu", out);
    fclose(fp);
    return n == 1 ? 0 : -1;
}

int read_first_line(const char *path, char *buf, size_t buflen)
{
    FILE *fp;

    if (!path || !buf || buflen == 0)
        return -1;
    fp = fopen(path, "r");
    if (!fp)
        return -1;
    if (!fgets(buf, (int)buflen, fp)) {
        fclose(fp);
        return -1;
    }
    fclose(fp);
    buf[strcspn(buf, "\r\n")] = '\0';
    return 0;
}

const char *env_or(const char *key, const char *fallback)
{
    const char *v = getenv(key);

    return (v && v[0]) ? v : fallback;
}

int hashed_id(char out[METRIC_ID_LEN + 1], const char *kind,
              const void *payload, size_t payload_len)
{
    unsigned char rnd[16];
    unsigned char digest[32];
    unsigned char buf[512];
    struct timespec ts;
    size_t n = 0;
    size_t klen;
    int fd;
    int i;

    if (!out || !kind)
        return -1;

    clock_gettime(CLOCK_REALTIME, &ts);
    memset(rnd, 0, sizeof(rnd));
    fd = open("/dev/urandom", O_RDONLY);
    if (fd >= 0) {
        if (read(fd, rnd, sizeof(rnd)) < 0)
            memset(rnd, 0, sizeof(rnd));
        close(fd);
    }
    klen = strlen(kind);
    if (klen > 64)
        klen = 64;
    memcpy(buf + n, kind, klen);
    n += klen;
    memcpy(buf + n, &ts, sizeof(ts));
    n += sizeof(ts);
    memcpy(buf + n, rnd, sizeof(rnd));
    n += sizeof(rnd);
    if (payload && payload_len) {
        if (payload_len > sizeof(buf) - n)
            payload_len = sizeof(buf) - n;
        memcpy(buf + n, payload, payload_len);
        n += payload_len;
    }
    sha256(buf, n, digest);
    for (i = 0; i < 32; i++)
        sprintf(out + i * 2, "%02x", digest[i]);
    out[METRIC_ID_LEN] = '\0';
    return 0;
}
