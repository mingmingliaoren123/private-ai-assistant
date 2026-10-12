// Package dailylog manages only A100 log files. It never walks user data.
package dailylog

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"syscall"
	"time"
)

const RetentionDays = 30

var names = map[string]bool{
	"sta100-web": true, "openclaw-gateway": true, "openclaw-init": true,
	"desktop-launch": true, "openclaw-restore": true,
}
var datedLog = regexp.MustCompile(`^(sta100-web|openclaw-gateway|openclaw-init|desktop-launch|openclaw-restore)(-legacy)?-(\d{4}-\d{2}-\d{2})(\.\d+)?\.log$`)
var nativeLog = regexp.MustCompile(`^openclaw-(\d{4}-\d{2}-\d{2})(\.\d+)?\.log$`)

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
	base := name + "-" + now.Format("2006-01-02") + ".log"
	path := filepath.Join(dir, base)
	f, err := openAppend(path)
	if err != nil {
		return "", err
	}
	f.Close()
	alias := filepath.Join(dir, name+".log")
	if info, err := os.Lstat(alias); err == nil && info.Mode().IsRegular() {
		// Preserve legacy contents; their date is the old file's last-write date.
		archive := fmt.Sprintf("%s-legacy-%s.%d.log", name, info.ModTime().In(now.Location()).Format("2006-01-02"), time.Now().UnixNano())
		if err := os.Rename(alias, filepath.Join(dir, archive)); err != nil {
			return "", err
		}
	} else if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	} else if err == nil && info.Mode()&os.ModeSymlink == 0 {
		return "", fmt.Errorf("invalid log alias: %s", alias)
	}
	if target, err := os.Readlink(alias); err == nil && target == base {
		return path, nil
	}
	tmp, err := os.CreateTemp(dir, ".a100-log-link-")
	if err != nil {
		return "", err
	}
	tmpPath := tmp.Name()
	tmp.Close()
	defer os.Remove(tmpPath)
	if err := os.Remove(tmpPath); err != nil {
		return "", err
	}
	if err := os.Symlink(base, tmpPath); err != nil {
		return "", err
	}
	if err := os.Rename(tmpPath, alias); err != nil {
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
	return errors.Join(errs...)
}

type Writer struct {
	mu              sync.Mutex
	dir, name, date string
	file            *os.File
	now             func() time.Time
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
		return nil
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
	if err := w.rotate(w.now()); err != nil {
		return 0, err
	}
	return w.file.Write(p)
}

func (w *Writer) Maintain() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	now := w.now()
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
		lastDate := time.Now().Format("2006-01-02")
		for {
			select {
			case <-done:
				return
			case now := <-ticker.C:
				if date := now.Format("2006-01-02"); date != lastDate {
					if err := w.Maintain(); err != nil {
						fmt.Fprintf(fallback, "A100 log maintenance: %v\n", err)
					} else {
						lastDate = date
					}
				}
			}
		}
	}()
	buf := make([]byte, 32*1024)
	for {
		n, readErr := input.Read(buf)
		if n > 0 {
			written, writeErr := w.Write(buf[:n])
			if writeErr != nil {
				fmt.Fprintf(fallback, "A100 log write: %v\n", writeErr)
			}
			if written < n {
				_, _ = fallback.Write(buf[written:n])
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
