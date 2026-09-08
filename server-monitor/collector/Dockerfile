FROM debian:trixie

RUN sudo apt-get update && sudo apt-get install -y \
    gcc make libmysqlclient-dev \
    && rm -rf /var/lib/apt/lists/*

COPY    src/ app/src
COPY Makefile /app
WORKDIR /app/src
RUN make

CMD ["./server-monitor"]