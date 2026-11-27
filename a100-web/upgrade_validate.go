package main

import (
	"fmt"
	"os"
	"path/filepath"
)

// validateUpgradeCandidate is deliberately independent from normal startup.
// In particular, it must not open SQLite or run any of the OpenClaw repair
// paths because the upgrade helper uses it before committing a new binary.
func validateUpgradeCandidate() error {
	executable, err := os.Executable()
	if err != nil {
		return fmt.Errorf("resolve executable: %w", err)
	}
	executable, err = filepath.EvalSymlinks(executable)
	if err != nil {
		return fmt.Errorf("resolve executable symlink: %w", err)
	}
	info, err := os.Stat(executable)
	if err != nil {
		return fmt.Errorf("stat executable: %w", err)
	}
	if info.IsDir() || info.Mode()&0111 == 0 {
		return fmt.Errorf("executable is not a runnable regular file")
	}
	if filepath.Base(executable) != "a100-web" || filepath.Base(filepath.Dir(executable)) != "bin" {
		return fmt.Errorf("upgrade candidate must run as bin/a100-web")
	}
	return nil
}
