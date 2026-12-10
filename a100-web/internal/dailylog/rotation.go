package dailylog

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

const MaxFileBytes int64 = 16 * 1024 * 1024

// Serialize writers of one service across processes, including rotation.
// FDs opened before a peer's rename are checked and reopened in rotate().
func (w *Writer) lockWrites() (func(), error) {
	if !names[w.name] {
		return nil, fmt.Errorf("unknown A100 log name: %s", w.name)
	}
	if err := ensureDir(w.dir); err != nil {
		return nil, err
	}
	dir := serviceDir(w.dir, w.name)
	if err := ensureDir(dir); err != nil {
		return nil, err
	}
	f, err := openAppend(filepath.Join(dir, ".a100-log-write.lock"))
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return func() { syscall.Flock(int(f.Fd()), syscall.LOCK_UN); f.Close() }, nil
}

func (w *Writer) writeBounded(p []byte) (int, error) {
	limit := w.maxFileBytes
	if limit <= 0 {
		limit = MaxFileBytes
	}
	written := 0
	for len(p) > 0 {
		info, err := w.file.Stat()
		if err != nil {
			return written, err
		}
		room := limit - info.Size()
		if room <= 0 {
			if err := w.rotateFullFile(); err != nil {
				return written, err
			}
			room = limit
		}
		count := len(p)
		if int64(count) > room {
			count = int(room)
		}
		n, err := w.file.Write(p[:count])
		written += n
		p = p[n:]
		if err != nil {
			return written, err
		}
		if n != count {
			return written, io.ErrShortWrite
		}
	}
	return written, nil
}

func (w *Writer) rotateFullFile() error {
	file := w.file.Name()
	// Reserve a unique numbered archive; never overwrite an existing volume.
	var archive string
	for suffix := time.Now().UnixNano(); ; suffix++ {
		archive = file[:len(file)-4] + fmt.Sprintf(".%d.log", suffix)
		f, err := os.OpenFile(archive, os.O_WRONLY|os.O_CREATE|os.O_EXCL|syscall.O_NOFOLLOW, 0600)
		if os.IsExist(err) {
			continue
		}
		if err != nil {
			return err
		}
		f.Close()
		break
	}
	if err := os.Rename(file, archive); err != nil {
		os.Remove(archive)
		return err
	}
	// The compatibility links still target the unnumbered active file.
	if err := w.file.Close(); err != nil {
		w.file = nil
		return err
	}
	w.file = nil
	f, err := openAppend(file)
	if err != nil {
		return err
	}
	w.file = f
	// Only rotation/maintenance scans the directory, never every log line.
	_ = enforceBudget(w.dir, w.now(), DirectoryBudgetBytes, DirectoryTargetBytes)
	return nil
}
