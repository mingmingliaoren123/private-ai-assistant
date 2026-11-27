package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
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
	return openBusinessStore(true)
}

// openBusinessStore keeps the post-upgrade service start free of implicit
// schema changes. A normal start retains the existing first-run behavior.
func openBusinessStore(initialize bool) (*businessStore, error) {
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
	_ = os.Chmod(path, 0o600)
	db.SetMaxOpenConns(1)
	store := &businessStore{db: db, path: path}
	if initialize {
		if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL)`); err != nil {
			db.Close()
			return nil, err
		}
		if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS mail_accounts (id TEXT PRIMARY KEY, value_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`); err != nil {
			db.Close()
			return nil, err
		}
		if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS mail_rag_items (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, message_key TEXT NOT NULL UNIQUE, thread_key TEXT NOT NULL, state TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`); err != nil {
			db.Close()
			return nil, err
		}
	} else if err := verifyBusinessStoreSchema(db); err != nil {
		db.Close()
		return nil, err
	}
	_ = os.Chmod(path, 0o600)
	return store, nil
}

func verifyBusinessStoreSchema(db *sql.DB) error {
	for _, table := range []string{"settings", "mail_accounts", "mail_rag_items"} {
		var name string
		if err := db.QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, table).Scan(&name); err != nil {
			return fmt.Errorf("required database table %s is unavailable: %w", table, err)
		}
	}
	return nil
}

func (s *businessStore) getMailAccount(ctx context.Context, id string) (MailAccount, error) {
	var raw []byte
	err := s.db.QueryRowContext(ctx, `SELECT value_json FROM mail_accounts WHERE id=?`, id).Scan(&raw)
	if err != nil {
		return MailAccount{}, err
	}
	var account MailAccount
	if err := json.Unmarshal(raw, &account); err != nil {
		return MailAccount{}, err
	}
	return account, nil
}

func (s *businessStore) listMailAccounts(ctx context.Context, out *[]MailAccount) error {
	rows, err := s.db.QueryContext(ctx, `SELECT value_json FROM mail_accounts ORDER BY updated_at ASC`)
	if err != nil {
		return err
	}
	defer rows.Close()
	accounts := make([]MailAccount, 0)
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			return err
		}
		var account MailAccount
		if err := json.Unmarshal(raw, &account); err != nil {
			return err
		}
		accounts = append(accounts, account)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	*out = accounts
	return nil
}

func (s *businessStore) putMailAccount(ctx context.Context, account MailAccount) error {
	raw, err := json.Marshal(account)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO mail_accounts(id,value_json,created_at,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at`, account.ID, raw, account.CreatedAt, account.UpdatedAt)
	return err
}

func (s *businessStore) deleteMailAccount(ctx context.Context, id string) (bool, error) {
	result, err := s.db.ExecContext(ctx, `DELETE FROM mail_accounts WHERE id=?`, id)
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	return n > 0, err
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

func (s *businessStore) updateSetting(ctx context.Context, key string, value any, update func() error) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var raw []byte
	err = tx.QueryRowContext(ctx, `SELECT value_json FROM settings WHERE key=?`, key).Scan(&raw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, value); err != nil {
			return err
		}
	}
	if update != nil {
		if err := update(); err != nil {
			return err
		}
	}
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO settings(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at`, key, payload, timeNowUTC()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *businessStore) audit(context.Context, string, string, string, string, any) {}

func timeNowUTC() string { return time.Now().UTC().Format(time.RFC3339Nano) }
