package main

import (
	"bufio"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// clawsMailAccount is a read-only summary of the non-sensitive account and
// server settings exposed by Claws Mail's accountrc. Credentials are never
// read from or written by A100.
type clawsMailAccount struct {
	ID        string `json:"id"`
	Source    string `json:"source"`
	Label     string `json:"label"`
	Address   string `json:"address"`
	Protocol  string `json:"protocol"`
	IMAPHost  string `json:"imapHost"`
	IMAPPort  int    `json:"imapPort"`
	IMAPTLS   bool   `json:"imapTLS"`
	IMAPStart bool   `json:"imapStartTLS"`
	IMAPUser  string `json:"imapUser"`
	Mailbox   string `json:"mailbox"`
	SMTPHost  string `json:"smtpHost"`
	SMTPPort  int    `json:"smtpPort"`
	SMTPTLS   bool   `json:"smtpTLS"`
	SMTPStart bool   `json:"smtpStartTLS"`
	SMTPUser  string `json:"smtpUser"`
	IMAPReady bool   `json:"imapReady"`
	SMTPReady bool   `json:"smtpReady"`
	Ready     bool   `json:"ready"`
}

var clawsAccountSectionPattern = regexp.MustCompile(`(?i)^\[Account:\s*(\d+)\]$`)

func (a *businessAPI) releaseRoot() string {
	if a.mailApp != nil {
		return a.mailApp.root()
	}
	if exe, err := os.Executable(); err == nil {
		return filepath.Dir(filepath.Dir(exe))
	}
	return "."
}

func clawsMailConfigDir(root string) string {
	return filepath.Join(root, "data", "claws-mail")
}

func (a *businessAPI) clawsConfigPath() string {
	return filepath.Join(clawsMailConfigDir(a.releaseRoot()), "accountrc")
}

func clawsConfigNumber(values map[string]string, key string, fallback int) int {
	value, err := strconv.Atoi(strings.TrimSpace(values[key]))
	if err != nil || value < 1 || value > 65535 {
		return fallback
	}
	return value
}

func clawsConfigTLS(values map[string]string, key string) (tls bool, startTLS bool) {
	switch strings.TrimSpace(values[key]) {
	case "1":
		return true, false
	case "2":
		return false, true
	default:
		return false, false
	}
}

func parseClawsMailAccounts(data []byte) []clawsMailAccount {
	type section struct {
		number string
		values map[string]string
	}
	var sections []section
	var current *section
	scanner := bufio.NewScanner(strings.NewReader(strings.TrimPrefix(string(data), "\ufeff")))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if match := clawsAccountSectionPattern.FindStringSubmatch(line); match != nil {
			sections = append(sections, section{number: match[1], values: map[string]string{}})
			current = &sections[len(sections)-1]
			continue
		}
		if current == nil || line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, ";") {
			continue
		}
		if key, value, found := strings.Cut(line, "="); found && strings.TrimSpace(key) != "" {
			current.values[strings.TrimSpace(key)] = strings.TrimSpace(value)
		}
	}

	accounts := make([]clawsMailAccount, 0, len(sections))
	for _, section := range sections {
		values := section.values
		protocol := strings.TrimSpace(values["protocol"])
		// Claws Mail uses 0 for POP3 and 1 for IMAP4. Do not send an IMAP
		// LOGIN to a POP3 server just because both are incoming protocols.
		isPOP3 := protocol == "0"
		isIMAP := protocol == "1"
		address := firstNonEmptyString(values["address"], values["email"], values["user_id"], values["recvuser"])
		incomingTLSKey, incomingPortKey, incomingPortFallback := "ssl_imap", "imap_port", 993
		if isPOP3 {
			incomingTLSKey, incomingPortKey, incomingPortFallback = "ssl_pop", "pop_port", 110
		}
		imapTLS, imapStartTLS := clawsConfigTLS(values, incomingTLSKey)
		smtpTLS, smtpStartTLS := clawsConfigTLS(values, "ssl_smtp")
		account := clawsMailAccount{
			ID:        "claws-" + section.number,
			Source:    "claws-mail",
			Label:     firstNonEmptyString(values["name"], values["account_name"], address, "Claws Mail "+section.number),
			Address:   address,
			Protocol:  "unsupported",
			IMAPHost:  firstNonEmptyString(values["receive_server"], values["recvserver"]),
			IMAPPort:  clawsConfigNumber(values, incomingPortKey, incomingPortFallback),
			IMAPTLS:   imapTLS,
			IMAPStart: imapStartTLS,
			IMAPUser:  firstNonEmptyString(values["user_id"], values["recvuser"], address),
			Mailbox:   firstNonEmptyString(values["imap_directory"], "INBOX"),
			SMTPHost:  firstNonEmptyString(values["smtp_server"], values["smtpserver"]),
			SMTPPort:  clawsConfigNumber(values, "smtp_port", 25),
			SMTPTLS:   smtpTLS,
			SMTPStart: smtpStartTLS,
			SMTPUser:  firstNonEmptyString(values["smtp_user_id"], values["smtpuser"], values["user_id"], address),
		}
		if isIMAP {
			account.Protocol = "imap"
		} else if isPOP3 {
			account.Protocol = "pop3"
		}
		// This deliberately ignores recvpass and smtppass. A configured account
		// is useful only as non-sensitive prefill for OpenClaw's native setup.
		account.IMAPReady = isIMAP && account.IMAPHost != "" && account.IMAPUser != ""
		account.SMTPReady = account.SMTPHost != "" && account.SMTPUser != ""
		account.Ready = account.IMAPReady
		accounts = append(accounts, account)
	}
	return accounts
}

func (a *businessAPI) clawsMailAccounts() ([]clawsMailAccount, error) {
	data, err := os.ReadFile(a.clawsConfigPath())
	if os.IsNotExist(err) {
		data = nil
	} else if err != nil {
		return nil, err
	}
	accounts := parseClawsMailAccounts(data)
	sort.Slice(accounts, func(i, j int) bool { return accounts[i].ID < accounts[j].ID })
	return accounts, nil
}

func (a *businessAPI) clawsAccountsRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 || parts[0] == "" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		accounts, err := a.clawsMailAccounts()
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "CLAWS_MAIL_CONFIG_FAILED", "Unable to read Claws Mail configuration")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"accounts": accounts, "configPath": a.clawsConfigPath()})
		return
	}
	writeAPIError(w, http.StatusNotFound, "CLAWS_ACCOUNT_NOT_FOUND", "Claws Mail account endpoint not found")
}
