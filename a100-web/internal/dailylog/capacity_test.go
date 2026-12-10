package dailylog

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"
)

func volumes(t *testing.T, dir, name string) []string {
	t.Helper()
	paths, err := filepath.Glob(filepath.Join(dir, name, name+"-20*.log"))
	if err != nil {
		t.Fatal(err)
	}
	sort.Strings(paths)
	return paths
}

func TestSizedRotationReopensPeerFilesAndPreservesLongRecord(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.Local)
	a := &Writer{dir: dir, name: "a100-web", now: func() time.Time { return now }, maxFileBytes: 64}
	b := &Writer{dir: dir, name: "a100-web", now: func() time.Time { return now }, maxFileBytes: 64}
	defer a.Close()
	defer b.Close()
	parts := []string{strings.Repeat("a", 40), strings.Repeat("b", 40), strings.Repeat("long", 60), "final"}
	for i, part := range parts {
		w := a
		if i%2 == 1 {
			w = b
		}
		if n, err := w.Write([]byte(part)); err != nil || n != len(part) {
			t.Fatal(n, err)
		}
	}
	var combined strings.Builder
	for _, file := range volumes(t, dir, "a100-web") {
		info, err := os.Stat(file)
		if err != nil || info.Size() > 64 {
			t.Fatal(info, err)
		}
		combined.WriteString(read(t, file))
	}
	if combined.String() != strings.Join(parts, "") {
		t.Fatal("rotation lost, duplicated or reordered content")
	}
	if read(t, filepath.Join(dir, "a100-web.log")) != "final" && !strings.HasSuffix(read(t, filepath.Join(dir, "a100-web.log")), "final") {
		t.Fatal("compatibility alias no longer targets active volume")
	}
}

func TestCapacityBudgetProtectsActiveLatestAndUnmanagedData(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.Local)
	for _, name := range []string{"a100-web", "openclaw"} {
		if err := os.Mkdir(filepath.Join(dir, name), 0700); err != nil {
			t.Fatal(err)
		}
	}
	files := []string{"a100-web/a100-web-2026-12-09.log", "a100-web/a100-web-2026-12-10.1.log", "a100-web/a100-web-2026-12-10.2.log", "a100-web/a100-web-2026-12-10.log", "openclaw/openclaw-2026-12-10.1.log", "openclaw/openclaw-2026-12-10.log"}
	for i, name := range files {
		p := filepath.Join(dir, name)
		put(t, p, "12345678")
		stamp := now.Add(time.Duration(i) * time.Second)
		if err := os.Chtimes(p, stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"private.json", "a100-web/not-a-log.txt", "a100-web/a100-web-2026-02-30.log"} {
		put(t, filepath.Join(dir, name), "untouched")
	}
	target := filepath.Join(t.TempDir(), "target")
	put(t, target, "protected")
	link := filepath.Join(dir, "a100-web", "a100-web-2026-12-10.99.log")
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	if err := enforceBudget(dir, now, 40, 32); err != nil {
		t.Fatal(err)
	}
	for _, name := range files[:2] {
		if _, err := os.Stat(filepath.Join(dir, name)); !os.IsNotExist(err) {
			t.Fatal("old volume retained", name, err)
		}
	}
	for _, name := range files[2:] {
		if read(t, filepath.Join(dir, name)) != "12345678" {
			t.Fatal(name)
		}
	}
	if read(t, target) != "protected" {
		t.Fatal("symlink target touched")
	}
	for _, name := range []string{"private.json", "a100-web/not-a-log.txt", "a100-web/a100-web-2026-02-30.log"} {
		if read(t, filepath.Join(dir, name)) != "untouched" {
			t.Fatal(name)
		}
	}
}

func TestCapacityBudgetNeverDeletesPinnedFilesToForceQuota(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	p, err := Path(dir, "a100-web", now)
	if err != nil {
		t.Fatal(err)
	}
	put(t, p, "active data")
	if err := enforceBudget(dir, now, 4, 2); err == nil {
		t.Fatal("protected overage must be reported")
	}
	if read(t, p) != "active data" {
		t.Fatal("active log was truncated")
	}
}

func TestRotationProcessHelper(t *testing.T) {
	if os.Getenv("A100_TEST_LOG_CHILD") != "1" {
		t.Skip("subprocess helper")
	}
	dir := os.Getenv("A100_TEST_LOG_DIR")
	id := os.Getenv("A100_TEST_LOG_ID")
	w := &Writer{dir: dir, name: "openclaw-init", now: time.Now, maxFileBytes: 128}
	defer w.Close()
	for i := 0; i < 20; i++ {
		if _, err := w.Write([]byte(fmt.Sprintf("writer=%s item=%02d\n", id, i))); err != nil {
			t.Fatal(err)
		}
	}
}

func TestConcurrentProcessesRotateWithoutWritingUnlinkedVolumes(t *testing.T) {
	dir := t.TempDir()
	commands := make([]*exec.Cmd, 3)
	outputs := make([]bytes.Buffer, 3)
	for i := range commands {
		cmd := exec.Command(os.Args[0], "-test.run=^TestRotationProcessHelper$")
		cmd.Env = append(os.Environ(), "A100_TEST_LOG_CHILD=1", "A100_TEST_LOG_DIR="+dir, fmt.Sprintf("A100_TEST_LOG_ID=%d", i))
		cmd.Stdout = &outputs[i]
		cmd.Stderr = &outputs[i]
		commands[i] = cmd
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
	}
	for i, cmd := range commands {
		if err := cmd.Wait(); err != nil {
			t.Fatal(err, outputs[i].String())
		}
	}
	var joined strings.Builder
	for _, file := range volumes(t, dir, "openclaw-init") {
		info, err := os.Stat(file)
		if err != nil || info.Size() > 128 {
			t.Fatal(info, err)
		}
		joined.WriteString(read(t, file))
	}
	for i := range commands {
		for j := 0; j < 20; j++ {
			line := fmt.Sprintf("writer=%d item=%02d\n", i, j)
			if strings.Count(joined.String(), line) != 1 {
				t.Fatal("missing or duplicated record", line)
			}
		}
	}
}
