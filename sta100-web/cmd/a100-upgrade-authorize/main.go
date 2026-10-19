// a100-upgrade-authorize is the only program granted passwordless sudo by
// the Deb package. It validates a narrow, fixed upgrade contract before
// replacing itself with the stable privileged Helper.
package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

const (
	appRoot        = "/opt/a100-private-ai-assistant"
	stateDir       = appRoot + "/.upgrade/state"
	incomingDir    = appRoot + "/.upgrade/incoming"
	launcher       = appRoot + "/scripts/sta100.sh"
	stableLauncher = "/usr/libexec/a100-private-ai-assistant/a100-runtime-launcher"
	helper         = "/usr/libexec/a100-private-ai-assistant/a100-upgrade-helper"
)

func main() {
	if os.Geteuid() != 0 {
		fatal(errors.New("must be run through sudo"))
	}
	args := os.Args[1:]
	if err := validateArguments(args); err != nil {
		fatal(err)
	}
	if err := ensureTrustedHelper(); err != nil {
		fatal(err)
	}
	if err := syscall.Exec(helper, append([]string{helper}, args...), []string{"PATH=/usr/sbin:/usr/bin:/sbin:/bin"}); err != nil {
		fatal(fmt.Errorf("start stable upgrade helper: %w", err))
	}
}

func validateArguments(args []string) error {
	if len(args) == 7 && args[0] == "recover" &&
		args[1] == "--root" && args[2] == appRoot &&
		args[3] == "--state-dir" && args[4] == stateDir &&
		args[5] == "--launcher" && (args[6] == launcher || args[6] == stableLauncher) {
		return nil
	}
	if len(args) != 14 || args[0] != "install" || args[1] != "--background" ||
		args[2] != "--transaction-id" || args[4] != "--package" ||
		args[6] != "--root" || args[7] != appRoot ||
		args[8] != "--state-dir" || args[9] != stateDir ||
		args[10] != "--web-pid" || args[12] != "--launcher" || (args[13] != launcher && args[13] != stableLauncher) {
		return errors.New("unsupported upgrade authorization request")
	}
	id := args[3]
	if !validTransactionID(id) {
		return errors.New("upgrade transaction identifier is invalid")
	}
	if args[5] != filepath.Join(incomingDir, id+".zip") {
		return errors.New("upgrade package is outside the controlled import directory")
	}
	pid, err := strconv.Atoi(args[11])
	if err != nil || pid < 2 {
		return errors.New("upgrade web process identifier is invalid")
	}
	return nil
}

func validTransactionID(value string) bool {
	if len(value) != 24 {
		return false
	}
	return strings.IndexFunc(value, func(char rune) bool {
		return !(char >= '0' && char <= '9' || char >= 'a' && char <= 'f')
	}) == -1
}

func ensureTrustedHelper() error {
	info, err := os.Lstat(helper)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&0111 == 0 {
		return errors.New("stable upgrade helper is unavailable")
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || stat.Uid != 0 || info.Mode().Perm()&022 != 0 {
		return errors.New("stable upgrade helper has unsafe ownership or permissions")
	}
	return nil
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "a100 upgrade authorization rejected:", err)
	os.Exit(1)
}
