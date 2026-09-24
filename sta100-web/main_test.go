package main

import "testing"

func TestDisplayArchitecture(t *testing.T) {
	tests := map[string]string{
		"amd64": "AMD",
		"386":   "AMD",
		"arm64": "ARM",
		"arm":   "ARM",
		"riscv": "RISCV",
	}
	for input, want := range tests {
		if got := displayArchitecture(input); got != want {
			t.Errorf("displayArchitecture(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestDashboardEntryURLUsesOpenClaw68ChatRoute(t *testing.T) {
	if got, want := dashboardEntryURL("http://127.0.0.1:18789/"), "http://127.0.0.1:18789/chat?session=agent%3Amain%3Amain"; got != want {
		t.Fatalf("dashboard entry = %q, want %q", got, want)
	}
}

func TestModelTestStateMessageNormalizesLegacyUnsavedSuccess(t *testing.T) {
	state := modelTestState{
		OK:           true,
		GenerationOK: true,
		Message:      legacyModelProbeUnsavedMessage,
	}
	if got := modelTestStateMessage(state); got != modelRealProbeSuccessMessage {
		t.Fatalf("model test message = %q, want %q", got, modelRealProbeSuccessMessage)
	}
}

func TestOpenClawOperationPathKeepsMailboxConnectionTestAvailable(t *testing.T) {
	service := &openClawService{}
	if service.isOpenClawOperationPath("mail-agent/accounts/example/test", "POST") {
		t.Fatal("mail connection test should not require Gateway readiness")
	}
	if !service.isOpenClawOperationPath("mail-agent/accounts/example/test-save", "POST") {
		t.Fatal("test-save must remain gated because it writes synchronized configuration")
	}
	if !service.isOpenClawOperationPath("mail-agent/chat", "POST") {
		t.Fatal("Mail Agent chat must require Gateway readiness")
	}
}
