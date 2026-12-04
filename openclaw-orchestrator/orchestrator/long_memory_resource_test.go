package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

// Exercise the embedded production worker with the real resource policy and
// controlled counters; never fill host memory/disk or contact an API.
func TestMemoryResourceFailureDetails(t *testing.T) {
	source, err := filepath.Abs("../../scripts/openclaw-runtime/arm-resource-notices.cjs")
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("../../config/arm-resource-notices.json")
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name                         string
		totalKiB, availableKiB, disk int
		want                         []MemoryResourceLimit
	}{
		{"memory", 4096000, 573440, 40, []MemoryResourceLimit{{"memory_percent", 86, 85}}},
		{"memory-boundary", 4096000, 614400, 40, []MemoryResourceLimit{{"memory_percent", 85, 85}}},
		{"available", 1024000, 299 * 1024, 40, []MemoryResourceLimit{{"available_memory", 299, 300}}},
		{"disk", 4096000, 2048000, 85, []MemoryResourceLimit{{"disk_percent", 85, 85}}},
		{"combined", 4096000, 256000, 91, []MemoryResourceLimit{{"memory_percent", 93.75, 85}, {"available_memory", 250, 300}, {"disk_percent", 91, 85}}},
		{"warning-only", 4096000, 819200, 84, nil},
		{"exactly-300MiB", 1024000, 300 * 1024, 40, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			runtime := filepath.Join(dir, "openclaw")
			if err := os.MkdirAll(filepath.Join(runtime, "scripts"), 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(runtime, "package.json"), []byte(`{"version":"2026.6.8"}`), 0600); err != nil {
				t.Fatal(err)
			}
			policyPath := filepath.Join(dir, "policy.json")
			if err := os.WriteFile(policyPath, raw, 0600); err != nil {
				t.Fatal(err)
			}
			t.Setenv("A100_RESOURCE_NOTICES_PATH", policyPath)
			counters := fmt.Sprintf("MemTotal: %d kB\nMemAvailable: %d kB\n", tc.totalKiB, tc.availableKiB)
			sourceJSON, _ := json.Marshal(source)
			countersJSON, _ := json.Marshal(counters)
			stub := fmt.Sprintf(`const fs=require('node:fs'); module.exports=require(%s).createResourceNotices({arch:'arm64',readFile:file=>file==='/proc/meminfo'?%s:fs.readFileSync(file,'utf8'),statfs:()=>({blocks:100,bfree:%d,bavail:%d})});`, sourceJSON, countersJSON, 100-tc.disk, 100-tc.disk)
			if err := os.WriteFile(filepath.Join(runtime, "scripts/arm-resource-notices.cjs"), []byte(stub), 0600); err != nil {
				t.Fatal(err)
			}
			config := filepath.Join(dir, "openclaw.json")
			original := []byte(`{"test":"unchanged"}`)
			if err := os.WriteFile(config, original, 0600); err != nil {
				t.Fatal(err)
			}
			s := &Service{configPath: config, pluginDir: filepath.Join(runtime, "dist/extensions")}
			for _, action := range []string{"probe", "index"} {
				_, err := s.memoryWorker(context.Background(), map[string]any{"action": action, "config": memoryFixture(), "agents": []string{"main"}})
				var failure *MemoryError
				if !errors.As(err, &failure) {
					t.Fatalf("missing typed failure: %v", err)
				}
				if len(tc.want) == 0 {
					// This fixture has no native index modules. Reaching module loading proves
					// the warning/boundary did not become a new admission rejection.
					if failure.Code == "MEMORY_RESOURCE_LIMIT" {
						t.Fatalf("incorrect resource rejection: %+v", failure)
					}
					continue
				}
				if failure.Code != "MEMORY_RESOURCE_LIMIT" || !reflect.DeepEqual(failure.ResourceLimits, tc.want) {
					t.Fatalf("got %+v, want %v", failure, tc.want)
				}
				job := MemoryJob{ID: action, Phase: "failed", Code: failure.Code, ResourceLimits: failure.ResourceLimits}
				if err := s.setMemoryJob(job); err != nil {
					t.Fatal(err)
				}
				restored := (&Service{configPath: config}).memoryJobSnapshot()
				if restored == nil || !reflect.DeepEqual(restored.ResourceLimits, tc.want) {
					t.Fatalf("details lost on reload: %+v", restored)
				}
			}
			actual, _ := os.ReadFile(config)
			if string(actual) != string(original) {
				t.Fatal("resource rejection changed configuration")
			}
		})
	}
}

func TestMemoryResourceDetailReadFailureKeepsRejection(t *testing.T) {
	dir := t.TempDir()
	runtime := filepath.Join(dir, "openclaw")
	if err := os.MkdirAll(filepath.Join(runtime, "scripts"), 0700); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(runtime, "package.json"), []byte(`{"version":"2026.6.8"}`), 0600)
	// Simulates a runtime whose policy has already been loaded before its file
	// becomes unavailable. Extra display metadata must not change the error.
	os.WriteFile(filepath.Join(runtime, "scripts/arm-resource-notices.cjs"), []byte(`module.exports={isEnabled:()=>true,snapshot:()=>({memory:{percent:90,availableMB:200,availableBytes:209715200},disk:{percent:90}}),levels:()=>['memory-critical','disk-warning']};`), 0600)
	t.Setenv("A100_RESOURCE_NOTICES_PATH", filepath.Join(dir, "missing-policy"))
	s := &Service{pluginDir: filepath.Join(runtime, "dist/extensions")}
	_, err := s.memoryWorker(context.Background(), map[string]any{"action": "probe"})
	var failure *MemoryError
	if !errors.As(err, &failure) || failure.Code != "MEMORY_RESOURCE_LIMIT" || len(failure.ResourceLimits) != 0 {
		t.Fatalf("display failure changed admission: %+v", err)
	}
}
