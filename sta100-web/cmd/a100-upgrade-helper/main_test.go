package main

import (
	"archive/zip"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestVerifyPackageAcceptsSignedPreservePackage(t *testing.T) {
	root := t.TempDir()
	private, public, packagePath := makeSignedPackage(t, root, false)
	_ = private
	verification, err := verifyPackage(packagePath, root, "")
	if err != nil {
		t.Fatalf("verifyPackage() error = %v", err)
	}
	if verification.Manifest.OpenClawPolicy.Action != "preserve" {
		t.Fatalf("action = %q", verification.Manifest.OpenClawPolicy.Action)
	}
	if verification.PackageSHA256 == "" {
		t.Fatal("package digest is empty")
	}
	if len(public) != ed25519.PublicKeySize {
		t.Fatal("test key was not generated")
	}
}

func TestVerifyPackageRejectsUnexpectedPayload(t *testing.T) {
	root := t.TempDir()
	_, _, packagePath := makeSignedPackage(t, root, true)
	if _, err := verifyPackage(packagePath, root, ""); err == nil {
		t.Fatal("verifyPackage() accepted an archive with an unexpected entry")
	}
}

func TestVerifyPackageRejectsMismatchedMailToolProtocol(t *testing.T) {
	root := t.TempDir()
	_, _, packagePath := makeSignedPackage(t, root, false)
	writeMailToolProtocol(t, root, 1)
	if _, err := verifyPackage(packagePath, root, ""); err == nil {
		t.Fatal("verifyPackage() accepted a mismatched installed mail tool protocol")
	}
}

func makeSignedPackage(t *testing.T, root string, extra bool) (ed25519.PrivateKey, ed25519.PublicKey, string) {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(root, "runtime"), 0700); err != nil {
		t.Fatal(err)
	}
	keys, err := json.Marshal(trustedKeyFile{Keys: []trustedKey{{ID: "test-key", PublicKey: base64.StdEncoding.EncodeToString(public)}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "runtime", "upgrade-trusted-keys.json"), keys, 0600); err != nil {
		t.Fatal(err)
	}
	writeMailToolProtocol(t, root, 2)
	binary, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	p := payload{Path: "payload/app/a100-web", SHA256: sha256Text(binary), Size: int64(len(binary))}
	checksums := []byte(p.SHA256 + "  " + p.Path + "\n")
	m := manifest{PackageType: "a100-offline-upgrade", FormatVersion: 1, AppVersion: "1.0.1", ReleaseSequence: 2, Architecture: normalizedArch(runtime.GOARCH), CustomerProfile: "anfu", MinimumUpgradeEngine: 2, LocalToolProtocol: 2, SigningKeyID: "test-key", ChecksumsSHA256: sha256Text(checksums), Payloads: []payload{p}}
	m.OpenClawPolicy.Action, m.OpenClawPolicy.PreserveState = "preserve", true
	m.StateMigrations.PlanID = "none"
	m.Database.FromSchemas, m.Database.TargetSchema = []int{1}, 1
	manifestBytes, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	signature := base64.StdEncoding.EncodeToString(ed25519.Sign(private, manifestBytes)) + "\n"
	packagePath := filepath.Join(root, "upgrade.zip")
	file, err := os.Create(packagePath)
	if err != nil {
		t.Fatal(err)
	}
	writer := zip.NewWriter(file)
	for name, data := range map[string][]byte{"manifest.json": manifestBytes, "manifest.sig": []byte(signature), "checksums.sha256": checksums, p.Path: binary} {
		entry, err := writer.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if extra {
		entry, err := writer.Create("payload/app/unexpected")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write([]byte("unexpected")); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	return private, public, packagePath
}

func writeMailToolProtocol(t *testing.T, root string, protocol int) {
	t.Helper()
	directory := filepath.Join(root, "data", "openclaw-state", "extensions", "a100-mail")
	if err := os.MkdirAll(directory, 0700); err != nil {
		t.Fatal(err)
	}
	content := []byte(`{"a100":{"mailToolProtocol":` + fmt.Sprint(protocol) + `}}`)
	if err := os.WriteFile(filepath.Join(directory, "package.json"), content, 0600); err != nil {
		t.Fatal(err)
	}
}
