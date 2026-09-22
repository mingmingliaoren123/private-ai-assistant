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
	if got, want := dashboardEntryURL("http://127.0.0.1:18789/"), "http://127.0.0.1:18789/chat?agent=main"; got != want {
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
