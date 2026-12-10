// Package dailylog manages only A100 log files. It never walks user data.
package dailylog

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"syscall"
	"time"
)

const RetentionDays = 30

var names = map[string]bool{
	"a100-web": true, "openclaw-gateway": true, "openclaw-init": true,
	"desktop-launch": true, "openclaw-restore": true,
}
var datedLog = regexp.MustCompile(`^(a100-web|openclaw-gateway|openclaw-init|desktop-launch|openclaw-restore)(-legacy)?-(\d{4}-\d{2}-\d{2})(\.\d+)?\.log$`)
var nativeLog = regexp.MustCompile(`^openclaw-(\d{4}-\d{2}-\d{2})(\.\d+)?\.log$`)
var legacyTimestamp = regexp.MustCompile(`^(?:\d{4}/\d{2}/\d{2}\s+\d{2}:\d{2}:\d{2}|\d{4}-\d{2}-\d{2}(?:\s+|T)\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+`)
var leadingBracketLevel = regexp.MustCompile(`(?i)^\s*\[(DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL)\]\s*`)
var leadingWordLevel = regexp.MustCompile(`(?i)^\s*(DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL)(?:\s*[:\-]\s*|\s+)`)
var componentLevel = regexp.MustCompile(`(?i)^(\s*(?:\[[^\]\r\n]+\]\s*)+)(DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL)\s*:\s*`)

func ensureDir(dir string) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	info, err := os.Lstat(dir)
	if err != nil {
		return err
	}
	if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("log directory must be a real directory: %s", dir)
	}
	return nil
}

func openAppend(path string) (*os.File, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY|syscall.O_NOFOLLOW|syscall.O_NONBLOCK, 0600)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		f.Close()
		if err != nil {
			return nil, err
		}
		return nil, fmt.Errorf("log is not a regular file: %s", path)
	}
	return f, nil
}

func serviceDir(dir, name string) string {
	return filepath.Join(dir, name)
}

func legacyArchiveName(name string, now time.Time) string {
	return fmt.Sprintf("%s-legacy-%s.%d.log", name, now.Format("2006-01-02"), time.Now().UnixNano())
}

func moveRegularFile(source, destination string, name string, now time.Time) error {
	if _, err := os.Lstat(destination); errors.Is(err, os.ErrNotExist) {
		return os.Rename(source, destination)
	} else if err != nil {
		return err
	}
	return os.Rename(source, filepath.Join(filepath.Dir(destination), legacyArchiveName(name, now)))
}

func migrateLegacyRootLogs(dir, name, destinationDir string, now time.Time) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if !entry.Type().IsRegular() || !datedLog.MatchString(entry.Name()) || !strings.HasPrefix(entry.Name(), name+"-") {
			continue
		}
		if err := moveRegularFile(filepath.Join(dir, entry.Name()), filepath.Join(destinationDir, entry.Name()), name, now); err != nil {
			return err
		}
	}
	alias := filepath.Join(dir, name+".log")
	info, err := os.Lstat(alias)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.Mode().IsRegular() {
		return moveRegularFile(alias, filepath.Join(destinationDir, legacyArchiveName(name, now)), name, now)
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return os.Remove(alias)
	}
	return fmt.Errorf("invalid log alias: %s", alias)
}

func updateAlias(dir, name, target string, now time.Time) error {
	alias := filepath.Join(dir, name+".log")
	if info, err := os.Lstat(alias); err == nil {
		switch {
		case info.Mode().IsRegular():
			if err := os.Rename(alias, filepath.Join(dir, legacyArchiveName(name, now))); err != nil {
				return err
			}
		case info.Mode()&os.ModeSymlink != 0:
			if err := os.Remove(alias); err != nil {
				return err
			}
		default:
			return fmt.Errorf("invalid log alias: %s", alias)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".a100-log-link-")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	if err := tmp.Close(); err != nil {
		return err
	}
	defer os.Remove(tmpPath)
	if err := os.Remove(tmpPath); err != nil {
		return err
	}
	if err := os.Symlink(target, tmpPath); err != nil {
		return err
	}
	return os.Rename(tmpPath, alias)
}

// Path prepares a dated file and an atomic compatibility link for old tail commands.
// A lock serializes first-use migration and concurrent writers' link updates.
func Path(dir, name string, now time.Time) (string, error) {
	if !names[name] {
		return "", fmt.Errorf("unknown A100 log name: %s", name)
	}
	if err := ensureDir(dir); err != nil {
		return "", err
	}
	lock, err := openAppend(filepath.Join(dir, ".a100-log.lock"))
	if err != nil {
		return "", err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		return "", err
	}
	defer syscall.Flock(int(lock.Fd()), syscall.LOCK_UN)
	logDir := serviceDir(dir, name)
	if err := ensureDir(logDir); err != nil {
		return "", err
	}
	if err := migrateLegacyRootLogs(dir, name, logDir, now); err != nil {
		return "", err
	}
	base := name + "-" + now.Format("2006-01-02") + ".log"
	path := filepath.Join(logDir, base)
	f, err := openAppend(path)
	if err != nil {
		return "", err
	}
	f.Close()
	if err := updateAlias(logDir, name, base, now); err != nil {
		return "", err
	}
	if err := updateAlias(dir, name, filepath.Join(name, name+".log"), now); err != nil {
		return "", err
	}
	return path, nil
}

// Cleanup retains today and the previous 29 calendar dates, irrespective of
// mtime. It ignores links, directories, unrelated files, and future dates.
func Cleanup(dir string, now time.Time) error {
	if err := ensureDir(dir); err != nil {
		return err
	}
	cutoff := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).AddDate(0, 0, -(RetentionDays - 1))
	var errs []error
	for _, location := range []struct {
		dir     string
		pattern *regexp.Regexp
		group   int
	}{
		{dir, datedLog, 3}, {filepath.Join(dir, "openclaw"), nativeLog, 1},
	} {
		info, err := os.Lstat(location.dir)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			continue
		}
		entries, err := os.ReadDir(location.dir)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		for _, entry := range entries {
			match := location.pattern.FindStringSubmatch(entry.Name())
			if match == nil || !entry.Type().IsRegular() {
				continue
			}
			date, err := time.ParseInLocation("2006-01-02", match[location.group], now.Location())
			if err != nil || !date.Before(cutoff) {
				continue
			}
			if err := os.Remove(filepath.Join(location.dir, entry.Name())); err != nil && !errors.Is(err, os.ErrNotExist) {
				errs = append(errs, err)
			}
		}
	}
	for name := range names {
		location := filepath.Join(dir, name)
		info, err := os.Lstat(location)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			continue
		}
		entries, err := os.ReadDir(location)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		for _, entry := range entries {
			match := datedLog.FindStringSubmatch(entry.Name())
			if match == nil || match[1] != name || !entry.Type().IsRegular() {
				continue
			}
			date, err := time.ParseInLocation("2006-01-02", match[3], now.Location())
			if err == nil && date.Before(cutoff) {
				if err := os.Remove(filepath.Join(location, entry.Name())); err != nil && !errors.Is(err, os.ErrNotExist) {
					errs = append(errs, err)
				}
			}
		}
	}
	if err := enforceBudget(dir, now, DirectoryBudgetBytes, DirectoryTargetBytes); err != nil {
		errs = append(errs, err)
	}
	return errors.Join(errs...)
}

type Writer struct {
	mu              sync.Mutex
	dir, name, date string
	file            *os.File
	now             func() time.Time
	maxFileBytes    int64 // zero selects the release default
}

func New(dir, name string) (*Writer, error) {
	w := &Writer{dir: dir, name: name, now: time.Now}
	if err := w.rotate(w.now()); err != nil {
		return nil, err
	}
	return w, nil
}

type synchronizedWriter struct {
	mu sync.Mutex
	io.Writer
}

func (w *synchronizedWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.Writer.Write(p)
}

func (w *Writer) rotate(now time.Time) error {
	date := now.Format("2006-01-02")
	if w.file != nil && w.date == date {
		// Another logger process may have rotated this same service file.
		openInfo, err := w.file.Stat()
		pathInfo, pathErr := os.Lstat(filepath.Join(serviceDir(w.dir, w.name), w.name+"-"+date+".log"))
		if err == nil && pathErr == nil && os.SameFile(openInfo, pathInfo) {
			return nil
		}
	}
	path, err := Path(w.dir, w.name, now)
	if err != nil {
		return err
	}
	f, err := openAppend(path)
	if err != nil {
		return err
	}
	if w.file != nil {
		w.file.Close()
	}
	w.file, w.date = f, date
	return nil
}

func (w *Writer) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	unlock, err := w.lockWrites()
	if err != nil {
		return 0, err
	}
	defer unlock()
	if err := w.rotate(w.now()); err != nil {
		return 0, err
	}
	return w.writeBounded(p)
}

func (w *Writer) Maintain() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	now := w.now()
	unlock, err := w.lockWrites()
	if err != nil {
		return err
	}
	defer unlock()
	if err := w.rotate(now); err != nil {
		return err
	}
	return Cleanup(w.dir, now)
}

func (w *Writer) Close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.file == nil {
		return nil
	}
	err := w.file.Close()
	w.file = nil
	return err
}

func formatLogLine(now time.Time, line string) string {
	hasNewline := strings.HasSuffix(line, "\n")
	line = strings.TrimSuffix(line, "\n")
	line = strings.TrimSuffix(line, "\r")
	line = legacyTimestamp.ReplaceAllString(line, "")
	level := "INFO"
	if match := leadingBracketLevel.FindStringSubmatch(line); len(match) > 1 {
		level = normalizeLevel(match[1])
		line = line[len(match[0]):]
	} else if match := leadingWordLevel.FindStringSubmatch(line); len(match) > 1 {
		level = normalizeLevel(match[1])
		line = line[len(match[0]):]
	} else if match := componentLevel.FindStringSubmatch(line); len(match) > 2 {
		level = normalizeLevel(match[2])
		line = match[1] + line[len(match[0]):]
	}
	formatted := fmt.Sprintf("%s [%s] %s", now.Format("2006-01-02 15:04:05"), level, line)
	if hasNewline {
		return formatted + "\n"
	}
	return formatted
}

func normalizeLevel(level string) string {
	level = strings.ToUpper(level)
	if level == "WARNING" {
		return "WARN"
	}
	return level
}

// Stream drains stdout/stderr without imposing line-length limits. A logging
// failure falls back to stderr instead of terminating the application pipe.
func Stream(dir, name string, input io.Reader, fallback io.Writer) error {
	fallback = &synchronizedWriter{Writer: fallback}
	w, err := New(dir, name)
	if err != nil {
		fmt.Fprintf(fallback, "A100 dated logging unavailable: %v\n", err)
		_, copyErr := io.Copy(fallback, input)
		return copyErr
	}
	defer w.Close()
	// Retention failure must not discard an otherwise writable daily log.
	if err := Cleanup(dir, time.Now()); err != nil {
		fmt.Fprintf(fallback, "A100 log maintenance: %v\n", err)
	}
	done := make(chan struct{})
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				if err := w.Maintain(); err != nil {
					fmt.Fprintf(fallback, "A100 log maintenance: %v\n", err)
				}
			}
		}
	}()
	reader := bufio.NewReader(input)
	for {
		line, readErr := reader.ReadString('\n')
		if len(line) > 0 {
			formatted := formatLogLine(time.Now(), line)
			written, writeErr := w.Write([]byte(formatted))
			if writeErr != nil {
				fmt.Fprintf(fallback, "A100 log write: %v\n", writeErr)
			}
			if written < len(formatted) {
				_, _ = fallback.Write([]byte(formatted[written:]))
			}
		}
		if readErr != nil {
			close(done)
			<-finished
			if errors.Is(readErr, io.EOF) {
				return nil
			}
			return readErr
		}
	}
}
