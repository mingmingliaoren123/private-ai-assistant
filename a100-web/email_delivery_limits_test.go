package main

import (
	"bufio"
	"context"
	"fmt"
	"net"
	"strings"
	"testing"
	"time"
)

func TestSMTPBlockedGreetingStopsWithContext(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	accepted := make(chan net.Conn, 1)
	go func() {
		conn, e := listener.Accept()
		if e == nil {
			accepted <- conn
		}
	}()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	result := make(chan error, 1)
	go func() {
		_, err := sendSMTPMessageWithAttachmentsContext(ctx, EmailSettings{Host: "127.0.0.1", Port: listener.Addr().(*net.TCPAddr).Port, FromEmail: "sender@example.com"}, []string{"to@example.com"}, nil, "test", "test", nil)
		result <- err
	}()
	conn := <-accepted
	defer conn.Close()
	cancel()
	select {
	case err := <-result:
		if err == nil {
			t.Fatal("blocked greeting succeeded")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("cancel did not stop SMTP")
	}
}

func TestSMTPAcceptanceAndFailureBoundaries(t *testing.T) {
	for _, stage := range []string{"quit-disconnect", "data-reject", "data-no-response"} {
		t.Run(stage, func(t *testing.T) {
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer listener.Close()
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			ended := make(chan struct{})
			go func() {
				defer close(ended)
				conn, err := listener.Accept()
				if err != nil {
					return
				}
				defer conn.Close()
				_ = conn.SetDeadline(time.Now().Add(3 * time.Second))
				fmt.Fprint(conn, "220 localhost ready\r\n")
				reader := bufio.NewReader(conn)
				for {
					line, err := reader.ReadString('\n')
					if err != nil {
						return
					}
					switch {
					case strings.HasPrefix(line, "EHLO"):
						fmt.Fprint(conn, "250 localhost\r\n")
					case strings.HasPrefix(line, "MAIL"), strings.HasPrefix(line, "RCPT"):
						fmt.Fprint(conn, "250 OK\r\n")
					case strings.HasPrefix(line, "DATA"):
						fmt.Fprint(conn, "354 continue\r\n")
						for {
							line, err = reader.ReadString('\n')
							if err != nil {
								return
							}
							if line == ".\r\n" {
								break
							}
						}
						if stage == "data-no-response" {
							cancel()
							return
						}
						if stage == "data-reject" {
							fmt.Fprint(conn, "550 rejected\r\n")
						} else {
							fmt.Fprint(conn, "250 accepted\r\n")
						}
					case strings.HasPrefix(line, "QUIT"):
						return
					}
				}
			}()
			_, err = sendSMTPMessageWithAttachmentsContext(ctx, EmailSettings{Host: "127.0.0.1", Port: listener.Addr().(*net.TCPAddr).Port, FromEmail: "sender@example.com"}, []string{"to@example.com"}, nil, "test", "body", nil)
			if stage == "quit-disconnect" {
				if err != nil {
					t.Fatalf("accepted mail must succeed: %v", err)
				}
			} else if err == nil {
				t.Fatal("unaccepted mail reported success")
			}
			<-ended
		})
	}
}
