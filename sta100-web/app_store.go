package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

// appStore intentionally holds only A100's local configuration metadata.
// OpenClaw remains the authority for models, channels, skills, and memory.
type businessStore struct {
	db   *sql.DB
	path string
}

func newBusinessStore() (*businessStore, error) {
	path := strings.TrimSpace(os.Getenv("STA100_DB_PATH"))
	if path == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil, err
		}
		path = filepath.Join(home, ".local", "share", "a100", "a100.db")
	}
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", "file:"+filepath.ToSlash(path)+"?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	store := &businessStore{db: db, path: path}
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL)`); err != nil {
		db.Close()
		return nil, err
	}
	return store, nil
}

func (s *businessStore) Close() error { return s.db.Close() }

func (s *businessStore) getSetting(ctx context.Context, key string, destination any) error {
	var value []byte
	err := s.db.QueryRowContext(ctx, `SELECT value_json FROM settings WHERE key=?`, key).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(value, destination)
}

func (s *businessStore) putSetting(ctx context.Context, key string, value any) error {
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO settings(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at`, key, payload, timeNowUTC())
	return err
}

func (s *businessStore) audit(context.Context, string, string, string, string, any) {}

func timeNowUTC() string { return time.Now().UTC().Format(time.RFC3339Nano) }
