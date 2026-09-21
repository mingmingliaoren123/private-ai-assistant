package main

import (
	"os"
	"strings"
	"testing"
)

func TestChannelQRModalCloseGuardCoversUserClosePaths(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	checks := []string{
		"function requestCloseModal()",
		"'close-modal':requestCloseModal",
		"if(e.target===e.currentTarget)requestCloseModal()",
		"if (!document.getElementById('modalBackdrop').hidden)",
		"requestCloseModal();\n      return;",
		"Boolean(state.channelQR?.finalizing)",
		"state.modalContext?.kind === 'channel-qr'",
	}
	for _, check := range checks {
		if !strings.Contains(js, check) {
			t.Errorf("frontend QR close protection is missing %q", check)
		}
	}
}

func TestChannelQRRequestsIgnoreResponsesAfterModalCloses(t *testing.T) {
	source, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatalf("read frontend source: %v", err)
	}
	js := string(source)
	if got := strings.Count(js, "if (!channelQRModalActive(channel, modalToken)) return;"); got < 4 {
		t.Fatalf("frontend has %d stale QR response guards, want at least 4", got)
	}
	if !strings.Contains(js, "void loadOpenClawChannels(true).catch(()=>null)") {
		t.Fatal("closing a QR modal must refresh the channel account state")
	}
}
