CC = gcc
CFLAGS = -Wall -Wextra -O2
LIBS = -lmysqlclient
SRC = src/main.c src/proc_reader.c src/docker_stats.c src/db_writer.c src/utils.c src/sha256.c
TARGET = server-monitor

$(TARGET): $(SRC)
	$(CC) $(CFLAGS) $(SRC) -o $(TARGET) $(LIBS)

clean:
	rm -f $(TARGET)
