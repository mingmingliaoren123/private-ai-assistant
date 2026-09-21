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

func TestDashboardEntryURLWithoutApplicationModelOpensModelSettings(t *testing.T) {
	if got, want := dashboardEntryURL("http://127.0.0.1:18789/", true), "http://127.0.0.1:18789/settings/model-providers"; got != want {
		t.Fatalf("dashboard entry = %q, want %q", got, want)
	}
}

func TestDashboardEntryURLWithApplicationModelOpensNewMainChat(t *testing.T) {
	if got, want := dashboardEntryURL("http://127.0.0.1:18789", false), "http://127.0.0.1:18789/new?agent=main"; got != want {
		t.Fatalf("dashboard entry = %q, want %q", got, want)
	}
}
