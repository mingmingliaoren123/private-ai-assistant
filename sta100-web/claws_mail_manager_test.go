package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestClawsMailStartUsesWritableDataDirectory(t *testing.T) {
	root := t.TempDir()
	configDir := clawsMailConfigDir(root)
	if err := os.MkdirAll(configDir, 0o700); err != nil {
		t.Fatal(err)
	}
	argsPath := filepath.Join(configDir, "args")
	envPath := filepath.Join(configDir, "env")
	launcher := filepath.Join(configDir, "claws-mail-test")
	script := "#!/bin/sh\nprintf '%s\\n' \"$@\" >\"$CLAWS_TEST_ARGS\"\nprintf 'HOME=%s\\nXDG_CONFIG_HOME=%s\\n' \"$HOME\" \"$XDG_CONFIG_HOME\" >\"$CLAWS_TEST_ENV\"\n"
	if err := os.WriteFile(launcher, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(root, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o700) })
	t.Setenv("CLAWS_MAIL_BIN", launcher)
	t.Setenv("CLAWS_TEST_ARGS", argsPath)
	t.Setenv("CLAWS_TEST_ENV", envPath)

	manager := &clawsMailManager{rootDir: root}
	if err := manager.start(); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for {
		if _, err := os.Stat(argsPath); err == nil {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("test Claws Mail launcher did not run")
		}
		time.Sleep(10 * time.Millisecond)
	}

	args, err := os.ReadFile(argsPath)
	if err != nil {
		t.Fatal(err)
	}
	wantArgs := "--alternate-config-dir\n" + configDir + "\n"
	if string(args) != wantArgs {
		t.Fatalf("arguments = %q, want %q", args, wantArgs)
	}
	environment, err := os.ReadFile(envPath)
	if err != nil {
		t.Fatal(err)
	}
	homeDir := filepath.Join(configDir, "home")
	if !strings.Contains(string(environment), "HOME="+homeDir+"\n") ||
		!strings.Contains(string(environment), "XDG_CONFIG_HOME="+filepath.Join(homeDir, ".config")+"\n") {
		t.Fatalf("unexpected Claws Mail environment: %s", environment)
	}
	if _, err := os.Stat(filepath.Join(configDir, "clawsrc")); err != nil {
		t.Fatalf("clawsrc was not initialized in the data directory: %v", err)
	}
	if _, err := os.Stat(filepath.Join(root, ".claws-mail")); !os.IsNotExist(err) {
		t.Fatalf("legacy application-root config directory was created: %v", err)
	}
}
