package main

import (
	"bufio"
	"context"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestParseClawsBridgeAccountsReadsClawsMailCredentials(t *testing.T) {
	config := []byte(`[Account: 1]
name=Primary
address=person@example.com
protocol=1
receive_server=imap.example.com
smtp_server=smtp.example.com
user_id=person@example.com
smtp_user_id=person@example.com
ssl_imap=2
ssl_smtp=1
imap_port=143
smtp_port=465
imap_directory=Inbox
recvpass=imap-code
smtppass=smtp-code
`)
	accounts := parseClawsBridgeAccounts(config, clawsMailSupplements{})
	if len(accounts) != 1 {
		t.Fatalf("got %d accounts, want 1", len(accounts))
	}
	account := accounts[0]
	if account.ID != "claws-1" || account.Address != "person@example.com" || account.Protocol != "imap" {
		t.Fatalf("unexpected account: %#v", account)
	}
	if account.IMAPTLS || !account.IMAPStart || !account.SMTPTLS || account.SMTPStart {
		t.Fatalf("unexpected TLS configuration: %#v", account)
	}
	if !account.IMAPReady || !account.SMTPReady || !account.Ready {
		t.Fatalf("Claws Mail credential state was not read: %#v", account)
	}
}

func TestParseClawsBridgeAccountsKeepsEachMailboxIndependent(t *testing.T) {
	config := []byte(`[Account: 1]
name=Ready account
address=ready@example.com
protocol=1
receive_server=imap.example.com
smtp_server=smtp.example.com
user_id=ready@example.com
recvpass=stored-by-claws

[Account: 2]
name=Incomplete account
address=incomplete@example.com
protocol=1
receive_server=imap.example.com
smtp_server=smtp.example.com
user_id=incomplete@example.com
`)
	accounts := parseClawsBridgeAccounts(config, clawsMailSupplements{})
	if len(accounts) != 2 {
		t.Fatalf("got %d accounts, want 2", len(accounts))
	}
	if accounts[0].ID != "claws-1" || !accounts[0].IMAPReady {
		t.Fatalf("ready account was not read from Claws Mail: %#v", accounts[0])
	}
	if accounts[1].ID != "claws-2" || accounts[1].IMAPReady || accounts[1].Ready {
		t.Fatalf("incomplete account should remain unavailable: %#v", accounts[1])
	}
}

func TestParseClawsBridgeAccountsUsesPOP3Settings(t *testing.T) {
	config := []byte(`[Account: 1]
address=person@example.com
protocol=0
receive_server=pop.example.com
smtp_server=smtp.example.com
user_id=person@example.com
ssl_pop=2
pop_port=110
ssl_smtp=1
smtp_port=465
`)
	accounts := parseClawsBridgeAccounts(config, clawsMailSupplements{})
	if len(accounts) != 1 {
		t.Fatalf("got %d accounts, want 1", len(accounts))
	}
	account := accounts[0]
	if account.Protocol != "pop3" || account.IMAPPort != 110 || account.IMAPTLS || !account.IMAPStart {
		t.Fatalf("POP3 settings were parsed as %#v", account)
	}
}

func TestProbePOP3LoginAuthenticatesWithoutMutatingMailbox(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	serverDone := make(chan error, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			serverDone <- err
			return
		}
		defer conn.Close()
		reader := bufio.NewReader(conn)
		if _, err := conn.Write([]byte("+OK local POP3 ready\r\n")); err != nil {
			serverDone <- err
			return
		}
		for _, want := range []string{"USER person@example.com", "PASS app-password", "STAT", "QUIT"} {
			line, err := reader.ReadString('\n')
			if err != nil {
				serverDone <- err
				return
			}
			if line != want+"\r\n" {
				serverDone <- &pop3TestError{got: line, want: want + "\\r\\n"}
				return
			}
			if _, err := conn.Write([]byte("+OK\r\n")); err != nil {
				serverDone <- err
				return
			}
		}
		serverDone <- nil
	}()
	port := listener.Addr().(*net.TCPAddr).Port
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := probePOP3LoginWithStartTLS(ctx, "127.0.0.1", port, false, false, "person@example.com", "app-password"); err != nil {
		t.Fatal(err)
	}
	if err := <-serverDone; err != nil {
		t.Fatal(err)
	}
}

type pop3TestError struct{ got, want string }

func (e *pop3TestError) Error() string { return "POP3 command = " + e.got + ", want " + e.want }

func TestParseClawsBridgeAccountsUsesChatSupplementOnlyForMissingFields(t *testing.T) {
	config := []byte(`[Account: 1]
address=person@example.com
protocol=1
receive_server=imap.example.com
smtp_server=smtp.example.com
user_id=person@example.com
`)
	accounts := parseClawsBridgeAccounts(config, clawsMailSupplements{Accounts: map[string]clawsMailAccountSupplement{
		"claws-1": {IMAPPassword: "test-imap-password", SMTPPassword: "test-smtp-password"},
	}})
	if len(accounts) != 1 || !accounts[0].Ready {
		t.Fatalf("chat supplement did not complete the Claws Mail account: %#v", accounts)
	}
}

func TestReadClawsMailSupplementsIgnoresUnstampedLegacyContent(t *testing.T) {
	path := filepath.Join(t.TempDir(), "openclaw-chat-supplements.json")
	if err := os.WriteFile(path, []byte(`{"version":1,"accounts":{"claws-1":{"imapPassword":"legacy-secret"}}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	supplements, err := readClawsMailSupplements(path)
	if err != nil {
		t.Fatal(err)
	}
	if len(supplements.Accounts) != 0 {
		t.Fatalf("unstamped content must be ignored: %#v", supplements)
	}
}

func TestClawsConfigPathUsesApplicationDataDirectory(t *testing.T) {
	root := t.TempDir()
	api := &businessAPI{mailApp: &clawsMailManager{rootDir: root}}
	want := filepath.Join(root, "data", "claws-mail", "accountrc")
	if got := api.clawsConfigPath(); got != want {
		t.Fatalf("clawsConfigPath() = %q, want %q", got, want)
	}
}
