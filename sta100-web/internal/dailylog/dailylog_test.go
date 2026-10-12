package dailylog

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func put(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}
}

func read(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestRetentionCalendarAndScope(t *testing.T) {
	// The interval crosses DST: retain calendar dates, not 30 * 24 hours.
	loc, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 10, 8, 0, 0, 0, loc)
	dir := t.TempDir()
	native := filepath.Join(dir, "openclaw")
	if err := os.Mkdir(native, 0700); err != nil {
		t.Fatal(err)
	}
	keep := []string{"sta100-web-2026-11-10.log", "sta100-web-2026-10-12.log", "openclaw-gateway-2026-11-11.log", "sta100-web-2026-02-30.log", "account-2026-01-01.log", "openclaw/openclaw-2026-10-12.2.log"}
	remove := []string{"sta100-web-2026-10-11.log", "openclaw-gateway-2026-01-01.log", "openclaw-init-legacy-2026-10-11.123.log", "openclaw/openclaw-2026-10-11.log", "openclaw/openclaw-2026-10-11.1.log"}
	for _, name := range append(keep, remove...) {
		put(t, filepath.Join(dir, name), "log")
	}
	// An old filename with a fresh mtime still expires; a valid recent date
	// with an old mtime remains. Neither links nor subdirectories are followed.
	old := time.Date(2000, 1, 1, 0, 0, 0, 0, loc)
	if err := os.Chtimes(filepath.Join(dir, keep[1]), old, old); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(t.TempDir(), "private.txt")
	put(t, target, "protected")
	link := filepath.Join(dir, "desktop-launch-2026-01-01.log")
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	sub := filepath.Join(dir, "openclaw-restore-2026-01-01.log")
	if err := os.Mkdir(sub, 0700); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(sub, "sta100-web-2026-01-01.log"), "nested")
	if err := Cleanup(dir, now); err != nil {
		t.Fatal(err)
	}
	for _, name := range keep {
		if got := read(t, filepath.Join(dir, name)); got != "log" {
			t.Fatal(name, got)
		}
	}
	for _, name := range remove {
		if _, err := os.Lstat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Fatalf("expired file remains: %s, %v", name, err)
		}
	}
	if _, err := os.Lstat(link); err != nil || read(t, target) != "protected" {
		t.Fatal("link or its target was affected", err)
	}
	if read(t, filepath.Join(sub, "sta100-web-2026-01-01.log")) != "nested" {
		t.Fatal("cleanup must not recurse")
	}
}

func TestLegacyMigrationAndConcurrentAppends(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 10, 10, 12, 0, 0, 0, time.Local)
	alias := filepath.Join(dir, "sta100-web.log")
	put(t, alias, "legacy contents\n")
	if err := os.Chtimes(alias, now, now); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			w := &Writer{dir: dir, name: "sta100-web", now: func() time.Time { return now }}
			defer w.Close()
			for j := 0; j < 30; j++ {
				if _, err := w.Write([]byte(fmt.Sprintf("writer=%d item=%d\n", i, j))); err != nil {
					t.Error(err)
					return
				}
			}
		}(i)
	}
	wg.Wait()
	archives, err := filepath.Glob(filepath.Join(dir, "sta100-web-legacy-*.log"))
	if err != nil || len(archives) != 1 {
		t.Fatal("legacy migration must happen once", archives, err)
	}
	if read(t, archives[0]) != "legacy contents\n" {
		t.Fatal("legacy content lost")
	}
	target, err := os.Readlink(alias)
	if err != nil || target != "sta100-web-2026-10-10.log" {
		t.Fatal(target, err)
	}
	content := read(t, alias)
	for i := 0; i < 12; i++ {
		for j := 0; j < 30; j++ {
			if strings.Count(content, fmt.Sprintf("writer=%d item=%d\n", i, j)) != 1 {
				t.Fatalf("missing or duplicate write: %d/%d", i, j)
			}
		}
	}
}

func TestRolloverWithoutRestartAndLongMessages(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 10, 10, 23, 59, 59, 0, time.Local)
	w := &Writer{dir: dir, name: "openclaw-gateway", now: func() time.Time { return now }}
	defer w.Close()
	if _, err := w.Write([]byte("before midnight\n")); err != nil {
		t.Fatal(err)
	}
	now = now.Add(2 * time.Second)
	long := strings.Repeat("long", 128*1024) + "\n"
	if _, err := w.Write([]byte(long)); err != nil {
		t.Fatal(err)
	}
	if read(t, filepath.Join(dir, "openclaw-gateway-2026-10-10.log")) != "before midnight\n" || read(t, filepath.Join(dir, "openclaw-gateway.log")) != long {
		t.Fatal("rollover lost or truncated output")
	}
	// Idle services also rotate through the same maintenance path.
	now = now.AddDate(0, 0, 1)
	if err := w.Maintain(); err != nil {
		t.Fatal(err)
	}
	target, err := os.Readlink(filepath.Join(dir, "openclaw-gateway.log"))
	if err != nil || target != "openclaw-gateway-2026-10-12.log" {
		t.Fatal(target, err)
	}
}

func TestRejectUnsafePathsAndDrainFallback(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "target")
	put(t, target, "protected")
	date := time.Now().Format("2006-01-02")
	if err := os.Symlink(target, filepath.Join(dir, "sta100-web-"+date+".log")); err != nil {
		t.Fatal(err)
	}
	var fallback bytes.Buffer
	input := strings.Repeat("message without newline", 10000)
	if err := Stream(dir, "sta100-web", strings.NewReader(input), &fallback); err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(fallback.String(), input) || read(t, target) != "protected" {
		t.Fatal("failed writer must drain input without touching target")
	}
	if _, err := Path(dir, "../account", time.Now()); err == nil {
		t.Fatal("path traversal accepted")
	}
	link := filepath.Join(t.TempDir(), "logs")
	if err := os.Symlink(dir, link); err != nil {
		t.Fatal(err)
	}
	if _, err := Path(link, "openclaw-init", time.Now()); err == nil {
		t.Fatal("symlink directory accepted")
	}
}

func TestStreamDoesNotTruncateLongOutput(t *testing.T) {
	dir := t.TempDir()
	input := strings.Repeat("log", 100000) + "\nfinal\n"
	var fallback bytes.Buffer
	if err := Stream(dir, "sta100-web", strings.NewReader(input), &fallback); err != nil {
		t.Fatal(err)
	}
	if read(t, filepath.Join(dir, "sta100-web.log")) != input || fallback.Len() != 0 {
		t.Fatal("stream lost output", fallback.String())
	}
}
