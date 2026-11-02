package orchestrator

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// A full OpenClaw CLI invocation loads the Node runtime and bundled modules.
// It is appropriate for a few authoritative read operations, but must never
// be multiplied by concurrent page reloads. This guard deliberately applies
// only to read commands: configuration and channel mutations keep their own
// existing serialization and timeout behaviour.
const readOnlyCLITimeout = 5 * time.Second

type readOnlyCLIEntry struct {
	done      chan struct{}
	running   bool
	output    []byte
	err       error
	expiresAt time.Time
	epoch     uint64
}

// runReadOnlyCLI coalesces identical OpenClaw CLI reads and keeps a very
// short successful result cache. The worker is independent from any one HTTP
// request, so aborting a browser reload cannot cause a second request to fork
// another process while the first one is still shutting down.
func (s *Service) runReadOnlyCLI(ctx context.Context, key string, ttl time.Duration, args ...string) ([]byte, error) {
	if ttl <= 0 {
		ttl = 3 * time.Second
	}
	now := time.Now()
	s.readOnlyMu.Lock()
	if s.readOnlyEntries == nil {
		s.readOnlyEntries = make(map[string]*readOnlyCLIEntry)
	}
	if s.readOnlyEpoch == nil {
		s.readOnlyEpoch = make(map[string]uint64)
	}
	if s.readOnlySlots == nil {
		s.readOnlySlots = make(chan struct{}, 1)
	}
	if existing := s.readOnlyEntries[key]; existing != nil {
		if !existing.running && existing.err == nil && now.Before(existing.expiresAt) {
			output := append([]byte(nil), existing.output...)
			s.readOnlyMu.Unlock()
			return output, nil
		}
		if existing.running {
			done := existing.done
			s.readOnlyMu.Unlock()
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-done:
				return append([]byte(nil), existing.output...), existing.err
			}
		}
		delete(s.readOnlyEntries, key)
	}
	entry := &readOnlyCLIEntry{done: make(chan struct{}), running: true, epoch: s.readOnlyEpoch[key]}
	s.readOnlyEntries[key] = entry
	slots := s.readOnlySlots
	s.readOnlyMu.Unlock()

	go func() {
		workerCtx, cancel := context.WithTimeout(context.Background(), readOnlyCLITimeout)
		defer cancel()
		var output []byte
		var err error
		select {
		case slots <- struct{}{}:
			output, err = s.run(workerCtx, nil, args...)
			<-slots
		case <-workerCtx.Done():
			err = workerCtx.Err()
		}

		s.readOnlyMu.Lock()
		entry.output = append([]byte(nil), output...)
		entry.err = err
		entry.running = false
		if err == nil && entry.epoch == s.readOnlyEpoch[key] {
			entry.expiresAt = time.Now().Add(ttl)
		} else if s.readOnlyEntries[key] == entry {
			delete(s.readOnlyEntries, key)
		}
		close(entry.done)
		s.readOnlyMu.Unlock()
	}()

	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-entry.done:
		return append([]byte(nil), entry.output...), entry.err
	}
}

// invalidateReadOnlyCLI makes a subsequent read authoritative immediately.
// A worker that started before invalidation may still finish, but its stale
// value is not retained or served to the next request.
func (s *Service) invalidateReadOnlyCLI(key string) {
	s.readOnlyMu.Lock()
	defer s.readOnlyMu.Unlock()
	if s.readOnlyEpoch == nil {
		s.readOnlyEpoch = make(map[string]uint64)
	}
	s.readOnlyEpoch[key]++
	if s.readOnlyEntries != nil {
		delete(s.readOnlyEntries, key)
	}
}

// bundledOpenClawVersion reads package metadata once. It intentionally never
// falls back to `openclaw --version`: a display-only version field must not be
// able to create a heavyweight process for every status request.
func (s *Service) bundledOpenClawVersion() string {
	s.versionMu.Lock()
	defer s.versionMu.Unlock()
	if s.versionResolved {
		return s.bundledVersion
	}
	s.versionResolved = true
	if strings.TrimSpace(s.bin) == "" {
		return ""
	}
	candidates := []string{
		filepath.Clean(filepath.Join(filepath.Dir(s.bin), "..", "package.json")),
		filepath.Clean(filepath.Join(filepath.Dir(s.bin), "..", "app", "package.json")),
	}
	for _, path := range candidates {
		raw, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		var manifest struct {
			Version string `json:"version"`
		}
		if json.Unmarshal(raw, &manifest) == nil && strings.TrimSpace(manifest.Version) != "" {
			s.bundledVersion = "OpenClaw " + strings.TrimSpace(manifest.Version)
			break
		}
	}
	return s.bundledVersion
}
