FROM golang:1.25-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -o /bin/telesrv ./cmd/telesrv

FROM alpine:latest
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=builder /bin/telesrv /bin/telesrv
COPY data/ ./data/
EXPOSE 2398 8080
CMD ["/bin/telesrv"]
