package main

import "testing"

const transactionID = "0123456789abcdef01234567"

func TestValidateArgumentsAcceptsOnlySupportedOperations(t *testing.T) {
	install := []string{"install", "--background", "--transaction-id", transactionID, "--package", incomingDir + "/" + transactionID + ".zip", "--root", appRoot, "--state-dir", stateDir, "--web-pid", "42", "--launcher", launcher}
	if err := validateArguments(install); err != nil {
		t.Fatalf("valid install rejected: %v", err)
	}
	stableInstall := []string{"install", "--background", "--transaction-id", transactionID, "--package", incomingDir + "/" + transactionID + ".zip", "--root", appRoot, "--state-dir", stateDir, "--web-pid", "42", "--launcher", stableLauncher}
	if err := validateArguments(stableInstall); err != nil {
		t.Fatalf("valid stable install rejected: %v", err)
	}
	recover := []string{"recover", "--root", appRoot, "--state-dir", stateDir, "--launcher", launcher}
	if err := validateArguments(recover); err != nil {
		t.Fatalf("valid recovery rejected: %v", err)
	}
	stableRecovery := []string{"recover", "--root", appRoot, "--state-dir", stateDir, "--launcher", stableLauncher}
	if err := validateArguments(stableRecovery); err != nil {
		t.Fatalf("stable recovery rejected: %v", err)
	}
}

func TestValidateArgumentsRejectsPrivilegeEscalationInputs(t *testing.T) {
	for _, args := range [][]string{
		{"verify", "--root", appRoot},
		{"install", "--background", "--transaction-id", transactionID, "--package", "/tmp/package.zip", "--root", appRoot, "--state-dir", stateDir, "--web-pid", "42", "--launcher", launcher},
		{"install", "--background", "--transaction-id", "not-an-id", "--package", incomingDir + "/not-an-id.zip", "--root", appRoot, "--state-dir", stateDir, "--web-pid", "42", "--launcher", launcher},
		{"install", "--background", "--transaction-id", transactionID, "--package", incomingDir + "/" + transactionID + ".zip", "--root", appRoot, "--state-dir", stateDir, "--web-pid", "1", "--launcher", launcher},
		{"recover", "--root", "/tmp", "--state-dir", stateDir, "--launcher", launcher},
		{"recover", "--root", appRoot, "--state-dir", stateDir, "--launcher", "/tmp/launcher"},
	} {
		if err := validateArguments(args); err == nil {
			t.Fatalf("unsafe arguments accepted: %#v", args)
		}
	}
}
