package orchestrator

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRunClassifiesTokenPlanLimitFromEitherCLIStream(t *testing.T) {
	for _, stream := range []string{"stdout", "stderr"} {
		t.Run(stream, func(t *testing.T) {
			dir := t.TempDir()
			bin := filepath.Join(dir, "openclaw")
			write := "printf '%s\\n' '⚠️ 已达到 Token Plan 用量上限：请升级 Token Plan 套餐或购买积分补充用量。 (2056)'"
			if stream == "stderr" {
				write += " >&2"
			}
			script := "#!/usr/bin/env bash\n" + write + "\nexit 1\n"
			if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
				t.Fatal(err)
			}
			_, err := New(Config{BinaryPath: bin}).run(context.Background(), nil, "agent", "--json")
			if !errors.Is(err, ErrProviderTokenPlanLimit) {
				t.Fatalf("error = %v, want ErrProviderTokenPlanLimit", err)
			}
			if strings.Contains(err.Error(), "Token Plan") {
				t.Fatalf("raw provider diagnostic leaked through error: %v", err)
			}
		})
	}
}

func TestRunClassifiesGenericProviderQuotaOnlyForAgentMessages(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "openclaw")
	if err := os.WriteFile(bin, []byte("#!/usr/bin/env bash\nprintf '%s\\n' 'quota exceeded' >&2\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	service := New(Config{BinaryPath: bin})
	_, agentErr := service.run(context.Background(), nil, "agent", "--json")
	if !errors.Is(agentErr, ErrProviderQuotaExceeded) {
		t.Fatalf("agent error = %v, want ErrProviderQuotaExceeded", agentErr)
	}
	_, otherErr := service.run(context.Background(), nil, "channels", "status")
	if errors.Is(otherErr, ErrProviderQuotaExceeded) || errors.Is(otherErr, ErrProviderTokenPlanLimit) {
		t.Fatalf("non-agent command was incorrectly classified: %v", otherErr)
	}
}
