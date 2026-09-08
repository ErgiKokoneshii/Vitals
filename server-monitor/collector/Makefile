CC = gcc
CFLAGS = -Wall -Wextra
SRC = src/main.c src/proc_reader.c src/docker_stats.c src/db_writer.c
TARGET = server-monitor

$(TARGET): $(SRC)
	$(CC) $(CFLAGS) $(SRC) -o $(TARGET) -lmysqlclient

clean:
	rm -f $(TARGET)