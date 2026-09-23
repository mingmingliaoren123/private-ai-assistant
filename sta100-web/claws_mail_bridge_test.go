package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOpenClawWorkspaceDirUsesRuntimeWorkspacePrecedence(t *testing.T) {
	t.Setenv("HOME", filepath.Join(t.TempDir(), "home"))
	t.Setenv("OPENCLAW_HOME", filepath.Join(t.TempDir(), "openclaw-home"))
	t.Setenv("OPENCLAW_PROFILE", "sta100")
	t.Setenv("OPENCLAW_WORKSPACE_DIR", filepath.Join(t.TempDir(), "explicit-workspace"))
	if got, want := openClawWorkspaceDir(), os.Getenv("OPENCLAW_WORKSPACE_DIR"); got != want {
		t.Fatalf("openClawWorkspaceDir() = %q, want explicit workspace %q", got, want)
	}

	t.Setenv("OPENCLAW_WORKSPACE_DIR", "")
	want := filepath.Join(os.Getenv("OPENCLAW_HOME"), ".openclaw", "workspace-sta100")
	if got := openClawWorkspaceDir(); got != want {
		t.Fatalf("openClawWorkspaceDir() = %q, want profile workspace %q", got, want)
	}

	t.Setenv("OPENCLAW_PROFILE", "default")
	want = filepath.Join(os.Getenv("OPENCLAW_HOME"), ".openclaw", "workspace")
	if got := openClawWorkspaceDir(); got != want {
		t.Fatalf("openClawWorkspaceDir() = %q, want default workspace %q", got, want)
	}
}

func TestWriteOpenClawMailContextIncludesDiscoveryInActiveWorkspace(t *testing.T) {
	root := t.TempDir()
	configDir := filepath.Join(root, "data", "claws-mail")
	if err := os.MkdirAll(configDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(configDir, "accountrc"), []byte(`[Account: 1]
name=Primary
address=person@example.com
protocol=1
receive_server=imap.example.com
smtp_server=smtp.example.com
user_id=person@example.com
recvpass=do-not-write-this
`), 0o600); err != nil {
		t.Fatal(err)
	}

	openclawHome := filepath.Join(t.TempDir(), "openclaw-home")
	t.Setenv("OPENCLAW_HOME", openclawHome)
	t.Setenv("OPENCLAW_PROFILE", "sta100")
	t.Setenv("OPENCLAW_WORKSPACE_DIR", "")
	api := &businessAPI{mailApp: &clawsMailManager{rootDir: root}}
	if err := api.writeOpenClawMailContext(); err != nil {
		t.Fatal(err)
	}

	workspace := filepath.Join(openclawHome, ".openclaw", "workspace-sta100")
	for _, name := range []string{"MAILBOX.md", "AGENTS.md"} {
		data, err := os.ReadFile(filepath.Join(workspace, name))
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		text := string(data)
		for _, want := range []string{"person@example.com", "imap.example.com:993", "## Discovered Claws Mail accounts"} {
			if !strings.Contains(text, want) {
				t.Errorf("%s does not contain %q:\n%s", name, want, text)
			}
		}
		if strings.Contains(text, "do-not-write-this") {
			t.Errorf("%s exposed a Claws Mail credential", name)
		}
	}
}

func TestParseClawsMailAccountsReadsOnlyNonSensitiveDetails(t *testing.T) {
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
	accounts := parseClawsMailAccounts(config)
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
		t.Fatalf("non-sensitive server details were not read: %#v", account)
	}
	raw, err := json.Marshal(account)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("imap-code")) || bytes.Contains(raw, []byte("smtp-code")) {
		t.Fatalf("account discovery exposed credentials: %s", raw)
	}
}

func TestParseClawsMailAccountsKeepsEachMailboxIndependent(t *testing.T) {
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
smtp_server=smtp.example.com
user_id=incomplete@example.com
`)
	accounts := parseClawsMailAccounts(config)
	if len(accounts) != 2 {
		t.Fatalf("got %d accounts, want 2", len(accounts))
	}
	if accounts[0].ID != "claws-1" || !accounts[0].IMAPReady {
		t.Fatalf("configured account was not read from Claws Mail: %#v", accounts[0])
	}
	if accounts[1].ID != "claws-2" || accounts[1].IMAPReady || accounts[1].Ready {
		t.Fatalf("incomplete account should remain unavailable: %#v", accounts[1])
	}
}

func TestParseClawsMailAccountsUsesPOP3Settings(t *testing.T) {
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
	accounts := parseClawsMailAccounts(config)
	if len(accounts) != 1 {
		t.Fatalf("got %d accounts, want 1", len(accounts))
	}
	account := accounts[0]
	if account.Protocol != "pop3" || account.IMAPPort != 110 || account.IMAPTLS || !account.IMAPStart {
		t.Fatalf("POP3 settings were parsed as %#v", account)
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
