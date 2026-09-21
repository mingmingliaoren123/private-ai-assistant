package main

import (
	"bufio"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// clawsBridgeAccount combines non-sensitive Claws Mail account settings with
// authorization state from STA-100's encrypted local credential vault.
type clawsBridgeAccount struct {
	ID                  string `json:"id"`
	Source              string `json:"source"`
	Label               string `json:"label"`
	Address             string `json:"address"`
	Protocol            string `json:"protocol"`
	CredentialStored    bool   `json:"credentialStored"`
	AuthorizationStored bool   `json:"authorizationStored"`
	AuthorizationStatus string `json:"authorizationStatus"`
	AuthorizationPath   string `json:"authorizationPath"`
	LastVerifiedAt      string `json:"lastVerifiedAt,omitempty"`
	IMAPHost            string `json:"imapHost"`
	IMAPPort            int    `json:"imapPort"`
	IMAPTLS             bool   `json:"imapTLS"`
	IMAPStart           bool   `json:"imapStartTLS"`
	IMAPUser            string `json:"imapUser"`
	Mailbox             string `json:"mailbox"`
	SMTPHost            string `json:"smtpHost"`
	SMTPPort            int    `json:"smtpPort"`
	SMTPTLS             bool   `json:"smtpTLS"`
	SMTPStart           bool   `json:"smtpStartTLS"`
	SMTPUser            string `json:"smtpUser"`
	IMAPPassword        string `json:"-"`
	SMTPPassword        string `json:"-"`
	IMAPReady           bool   `json:"imapReady"`
	SMTPReady           bool   `json:"smtpReady"`
	Ready               bool   `json:"ready"`
}

// clawsMailSupplements is retained only to migrate releases that used the old
// chat-supplement file. New credentials are stored in the encrypted vault.
type clawsMailSupplements struct {
	Version  int                                   `json:"version"`
	Source   string                                `json:"source"`
	Accounts map[string]clawsMailAccountSupplement `json:"accounts"`
}

type clawsMailAccountSupplement struct {
	IMAPHost     string `json:"imapHost,omitempty"`
	IMAPPort     int    `json:"imapPort,omitempty"`
	IMAPTLS      *bool  `json:"imapTLS,omitempty"`
	IMAPStartTLS *bool  `json:"imapStartTLS,omitempty"`
	IMAPUser     string `json:"imapUser,omitempty"`
	IMAPPassword string `json:"imapPassword,omitempty"`
	Mailbox      string `json:"mailbox,omitempty"`
	SMTPHost     string `json:"smtpHost,omitempty"`
	SMTPPort     int    `json:"smtpPort,omitempty"`
	SMTPTLS      *bool  `json:"smtpTLS,omitempty"`
	SMTPStartTLS *bool  `json:"smtpStartTLS,omitempty"`
	SMTPUser     string `json:"smtpUser,omitempty"`
	SMTPPassword string `json:"smtpPassword,omitempty"`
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

func (a *businessAPI) clawsMailSupplementsPath() string {
	return filepath.Join(a.releaseRoot(), "data", "claws-mail", "openclaw-chat-supplements.json")
}

func readClawsMailSupplements(path string) (clawsMailSupplements, error) {
	fallback := clawsMailSupplements{Version: 1, Source: "openclaw-chat", Accounts: map[string]clawsMailAccountSupplement{}}
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return fallback, nil
	}
	if err != nil {
		return fallback, err
	}
	var result clawsMailSupplements
	if err := json.Unmarshal(data, &result); err != nil {
		return fallback, err
	}
	// Never treat a legacy credential store copied into this filename as a chat
	// supplement. Real supplements are stamped by sta100-mail configure.
	if result.Source != "openclaw-chat" {
		return fallback, nil
	}
	result.Version = 1
	if result.Accounts == nil {
		result.Accounts = map[string]clawsMailAccountSupplement{}
	}
	return result, nil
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

func parseClawsBridgeAccounts(data []byte, supplements clawsMailSupplements) []clawsBridgeAccount {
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

	accounts := make([]clawsBridgeAccount, 0, len(sections))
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
		account := clawsBridgeAccount{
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
		supplement := supplements.Accounts[account.ID]
		if account.IMAPHost == "" {
			account.IMAPHost = strings.TrimSpace(supplement.IMAPHost)
		}
		if supplement.IMAPPort > 0 {
			account.IMAPPort = supplement.IMAPPort
		}
		if supplement.IMAPTLS != nil {
			account.IMAPTLS = *supplement.IMAPTLS
		}
		if supplement.IMAPStartTLS != nil {
			account.IMAPStart = *supplement.IMAPStartTLS
		}
		if account.IMAPUser == "" {
			account.IMAPUser = strings.TrimSpace(supplement.IMAPUser)
		}
		if account.Mailbox == "" {
			account.Mailbox = strings.TrimSpace(supplement.Mailbox)
		}
		if account.SMTPHost == "" {
			account.SMTPHost = strings.TrimSpace(supplement.SMTPHost)
		}
		if supplement.SMTPPort > 0 {
			account.SMTPPort = supplement.SMTPPort
		}
		if supplement.SMTPTLS != nil {
			account.SMTPTLS = *supplement.SMTPTLS
		}
		if supplement.SMTPStartTLS != nil {
			account.SMTPStart = *supplement.SMTPStartTLS
		}
		if account.SMTPUser == "" {
			account.SMTPUser = strings.TrimSpace(supplement.SMTPUser)
		}
		// A credential entered through the local secure authorization page is
		// explicit and freshly verified, so it takes precedence over any legacy
		// plaintext value that may still exist in accountrc.
		imapPassword := firstNonEmptyString(supplement.IMAPPassword, values["recvpass"])
		smtpPassword := firstNonEmptyString(supplement.SMTPPassword, supplement.IMAPPassword, values["smtppass"], values["recvpass"])
		account.IMAPReady = (isIMAP || isPOP3) && account.IMAPHost != "" && account.IMAPUser != "" && imapPassword != ""
		account.SMTPReady = account.SMTPHost != "" && account.SMTPUser != "" && smtpPassword != ""
		account.Ready = account.IMAPReady && account.SMTPReady
		account.IMAPPassword = imapPassword
		account.SMTPPassword = smtpPassword
		account.CredentialStored = imapPassword != "" || smtpPassword != ""
		account.AuthorizationStatus = "authorization_required"
		if account.Ready {
			account.AuthorizationStatus = "ready"
		}
		account.AuthorizationPath = "/?mailbox=" + account.ID + "&authorize=1#apps"
		accounts = append(accounts, account)
	}
	return accounts
}

func (a *businessAPI) clawsBridgeAccounts() ([]clawsBridgeAccount, error) {
	payload, err := a.readMailCredentialPayload()
	if err != nil {
		return nil, err
	}
	supplements := clawsMailSupplements{Version: 1, Source: "encrypted-vault", Accounts: map[string]clawsMailAccountSupplement{}}
	for id, record := range payload.Accounts {
		if record.Source != "claws-mail" {
			continue
		}
		// Claws Mail remains authoritative for account and server settings. The
		// encrypted vault only supplies credentials that Claws Mail does not expose.
		supplements.Accounts[id] = clawsMailAccountSupplement{
			IMAPPassword: record.IMAPPassword,
			SMTPPassword: record.SMTPPassword,
		}
	}
	data, err := os.ReadFile(a.clawsConfigPath())
	if os.IsNotExist(err) {
		data = nil
	}
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	accounts := parseClawsBridgeAccounts(data, supplements)
	for index := range accounts {
		if record, ok := payload.Accounts[accounts[index].ID]; ok && record.Source == "claws-mail" {
			accounts[index].LastVerifiedAt = record.VerifiedAt
			accounts[index].CredentialStored = record.IMAPPassword != "" || record.SMTPPassword != ""
			accounts[index].AuthorizationStored = accounts[index].CredentialStored
		}
	}
	sort.Slice(accounts, func(i, j int) bool { return accounts[i].ID < accounts[j].ID })
	return accounts, nil
}

func (a *businessAPI) clawsMailboxByID(id string) (clawsBridgeAccount, bool) {
	data, err := os.ReadFile(a.clawsConfigPath())
	if err != nil {
		return clawsBridgeAccount{}, false
	}
	for _, account := range parseClawsBridgeAccounts(data, clawsMailSupplements{}) {
		if account.ID == id {
			return account, true
		}
	}
	return clawsBridgeAccount{}, false
}

func mailRecordFromClawsAccount(account clawsBridgeAccount) mailCredentialRecord {
	return mailCredentialRecord{
		Source: "claws-mail", Protocol: account.Protocol, Label: account.Label, Address: account.Address,
		IMAPHost: account.IMAPHost, IMAPPort: account.IMAPPort, IMAPTLS: account.IMAPTLS, IMAPStartTLS: account.IMAPStart,
		IMAPUser: account.IMAPUser, Mailbox: account.Mailbox,
		SMTPHost: account.SMTPHost, SMTPPort: account.SMTPPort, SMTPTLS: account.SMTPTLS, SMTPStartTLS: account.SMTPStart,
		SMTPUser: account.SMTPUser,
	}
}

func (a *businessAPI) clawsAccountsRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 || parts[0] == "" {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		accounts, err := a.clawsBridgeAccounts()
		if err != nil {
			writeAPIError(w, http.StatusInternalServerError, "CLAWS_MAIL_CONFIG_FAILED", "Unable to read Claws Mail configuration")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"accounts": accounts, "configPath": a.clawsConfigPath()})
		return
	}
	writeAPIError(w, http.StatusNotFound, "CLAWS_ACCOUNT_NOT_FOUND", "Claws Mail account endpoint not found")
}
