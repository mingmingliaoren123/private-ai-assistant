package main

import (
	"context"
	"errors"
	"net/http"
	"time"

	"openclaw-orchestrator/orchestrator"
)

func writeWebSearchError(w http.ResponseWriter, err error) {
	var typed *orchestrator.WebSearchError
	if !errors.As(err, &typed) {
		writeOpenClawError(w, err)
		return
	}
	status := http.StatusBadRequest
	if typed.Code == "SEARCH_CONFIG_CONFLICT" {
		status = http.StatusConflict
	}
	if typed.Code == "SEARCH_CONFIG_UNAVAILABLE" || typed.Code == "SEARCH_SAVE_UNCONFIRMED" {
		status = http.StatusServiceUnavailable
	}
	// Stable codes are localized by the client. Do not return upstream errors
	// or raw configuration values that may contain credentials.
	writeAPIError(w, status, typed.Code, "Web search settings could not be processed.")
}

func (s *openClawService) webSearchHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		settings, err := s.service.WebSearchSettings()
		if err != nil {
			writeWebSearchError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, settings)
		return
	}
	if !allowMutation(w, r, http.MethodPut) {
		return
	}
	var request orchestrator.WebSearchUpdate
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	var result orchestrator.WebSearchSettings
	err := s.service.WithOpenClawOperation(ctx, "web-search-config", "", func() error {
		var err error
		result, err = s.service.SaveWebSearch(ctx, request)
		return err
	})
	if err != nil {
		writeWebSearchError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (s *openClawService) webSearchTestHandler(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var request struct {
		Revision string `json:"revision"`
	}
	if err := decodeJSONBody(w, r, &request); err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	var result orchestrator.WebSearchTest
	err := s.service.WithOpenClawOperation(ctx, "web-search-test", "", func() error {
		var err error
		result, err = s.service.TestWebSearch(ctx, request.Revision)
		return err
	})
	if err != nil {
		writeWebSearchError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
