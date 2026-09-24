package main

import (
	"errors"
	"net/http"
	"strings"
	"time"
)

type businessAPI struct {
	store     *businessStore
	openClaw  *openClawService
	mailAgent *mailAgentService
}

func newBusinessAPI(store *businessStore, openClaw *openClawService) *businessAPI {
	mailAgent := newMailAgentService(store, openClaw)
	// Mail RAG is intentionally dormant until its product workflow is enabled.
	return &businessAPI{store: store, openClaw: openClaw, mailAgent: mailAgent}
}

func (a *businessAPI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/v1/"), "/")
	parts := strings.Split(path, "/")
	if path == "" {
		writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "API endpoint not found")
		return
	}
	switch parts[0] {
	case "settings":
		a.settingsRouter(w, r, parts[1:])
	case "email":
		a.emailRouter(w, r, parts[1:])
	case "mail-agent":
		a.mailAgentRouter(w, r, parts[1:])
	case "assistant":
		a.assistantRouter(w, r, parts[1:])
	case "openclaw":
		a.businessOpenClawRouter(w, r, parts[1:])
	case "apps":
		a.appsRouter(w, r, parts[1:])
	case "system":
		a.systemRouter(w, r, parts[1:])
	case "agent-backups":
		a.agentBackupsHandler(w, r)
	default:
		writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "API endpoint not found")
	}
}

func (a *businessAPI) settingsRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) > 0 && parts[0] == "model" {
		a.settingsModelRouter(w, r, parts[1:])
		return
	}
	writeAPIError(w, http.StatusNotFound, "API_NOT_FOUND", "Settings endpoint not found")
}

func writeBusinessError(w http.ResponseWriter, err error) {
	message := "Local configuration store failed"
	if errors.Is(err, contextCanceledError) {
		message = "Request cancelled"
	}
	writeAPIError(w, http.StatusInternalServerError, "CONFIG_STORE_FAILED", message)
}

var contextCanceledError = errors.New("context canceled")

func requestOperator(*http.Request) string { return "local-user" }

func currentText() string { return time.Now().Format("2006-01-02 15:04") }

func writeTODO(w http.ResponseWriter, code, message string, missing []string) {
	writeJSON(w, http.StatusNotImplemented, map[string]any{"error": map[string]any{"code": code, "message": message, "missing": missing}})
}
