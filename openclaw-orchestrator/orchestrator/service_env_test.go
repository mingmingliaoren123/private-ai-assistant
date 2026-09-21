package orchestrator

import (
	"strings"
	"testing"
)

func TestCommandEnvForcesOpenClawUpdatesOff(t *testing.T) {
	t.Setenv("OPENCLAW_NO_AUTO_UPDATE", "0")
	service := New(Config{})
	env := service.commandEnv()

	var values []string
	for _, entry := range env {
		if strings.HasPrefix(entry, "OPENCLAW_NO_AUTO_UPDATE=") {
			values = append(values, entry)
		}
	}
	if len(values) != 1 || values[0] != "OPENCLAW_NO_AUTO_UPDATE=1" {
		t.Fatalf("OPENCLAW_NO_AUTO_UPDATE entries = %v, want [OPENCLAW_NO_AUTO_UPDATE=1]", values)
	}
}
