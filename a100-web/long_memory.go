package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"openclaw-orchestrator/orchestrator"
	"strings"
	"time"
)

func writeMemoryError(w http.ResponseWriter, err error) {
	var e *orchestrator.MemoryError
	if !errors.As(err, &e) {
		writeOpenClawError(w, err)
		return
	}
	status := http.StatusBadRequest
	if e.Code == "MEMORY_CONFLICT" {
		status = http.StatusConflict
	}
	writeAPIError(w, status, e.Code, "Long-term memory operation could not be completed.")
}
func (s *openClawService) longMemoryHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		v, e := s.service.LongMemorySettings()
		if e != nil {
			writeMemoryError(w, e)
			return
		}
		v.SubmissionState = s.service.MemorySubmissionState(r.URL.Query().Get("requestId"))
		writeJSON(w, http.StatusOK, v)
		return
	}
	if !allowMutation(w, r, http.MethodPut) {
		return
	}
	var u orchestrator.MemoryUpdate
	if decodeJSONBody(w, r, &u) != nil {
		return
	}
	v, e := s.service.StartLongMemory(r.Context(), u)
	if e != nil {
		writeMemoryError(w, e)
		return
	}
	writeJSON(w, http.StatusAccepted, v)
}
func (s *openClawService) memoryFilesHandler(w http.ResponseWriter, r *http.Request) {
	action := "files"
	agent := r.URL.Query().Get("agent")
	name := r.URL.Query().Get("path")
	content, revision := "", ""
	if r.Method == http.MethodGet {
		if name != "" {
			action = "read"
		}
	} else {
		if r.Method != http.MethodPut && r.Method != http.MethodDelete {
			w.Header().Set("Allow", "GET, PUT, DELETE")
			writeAPIError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Method not allowed")
			return
		}
		if !allowMutation(w, r, r.Method) {
			return
		}
		var u struct {
			Agent    string `json:"agent"`
			Path     string `json:"path"`
			Content  string `json:"content"`
			Revision string `json:"revision"`
		}
		if decodeMemoryFileBody(w, r, &u) != nil {
			return
		}
		if len(u.Content) > 256*1024 {
			writeMemoryError(w, &orchestrator.MemoryError{Code: "MEMORY_FILE_TOO_LARGE"})
			return
		}
		agent, name, content, revision = u.Agent, u.Path, u.Content, u.Revision
		action = "write"
		if r.Method == http.MethodDelete {
			action = "delete"
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	var result any
	run := func() error {
		v, e := s.service.MemoryFiles(ctx, action, agent, name, content, revision)
		result = v
		return e
	}
	var err error
	if action == "write" || action == "delete" {
		err = s.service.WithOpenClawOperation(ctx, "memory-file", agent, run)
	} else {
		err = run()
	}
	if err != nil {
		writeMemoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

// The general API keeps its 64 KiB limit. Only bounded memory-file requests
// accept JSON escaping overhead for 256 KiB of UTF-8 content.
func decodeMemoryFileBody(w http.ResponseWriter, r *http.Request, dst any) error {
	if !strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		writeAPIError(w, 415, "JSON_REQUIRED", "Request must use application/json")
		return errors.New("json required")
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2*1024*1024))
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		writeAPIError(w, 400, "INVALID_JSON", "Invalid memory file request")
		return err
	}
	if err := d.Decode(&struct{}{}); err != io.EOF {
		writeAPIError(w, 400, "INVALID_JSON", "Expected one JSON object")
		return errors.New("multiple JSON objects")
	}
	return nil
}

func (s *openClawService) memoryCheckHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	v, err := s.service.CheckLongMemoryActivation(r.Context())
	if err != nil {
		writeMemoryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}
