package main

import (
	"os"
	"strings"
	"testing"
)

func TestOfflineUpgradeModalSurvivesWebRestart(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatal(err)
	}
	source := string(raw)
	for _, expected := range []string{
		"a100-offline-upgrade-resume-v1",
		"writeOfflineUpgradeResume",
		"void restoreOfflineUpgradeModal()",
		"reloadPending",
		"window.location.reload()",
		"upgradeInstallPending",
	} {
		if !strings.Contains(source, expected) {
			t.Fatalf("offline upgrade UI is missing restart recovery marker %q", expected)
		}
	}
	if !strings.Contains(source, "if(state.upgradeInstallPending)return false") {
		t.Fatal("an active offline upgrade modal must not be dismissible")
	}
}

func TestFactoryResetProgressHasEnglishTranslations(t *testing.T) {
	raw, err := os.ReadFile("assets/app.js")
	if err != nil {
		t.Fatal(err)
	}
	source := string(raw)
	for _, expected := range []string{
		"'正在创建并校验恢复出厂后的数据目录':'Creating and validating the factory-reset data directories.'",
		"'恢复出厂升级失败，已恢复原版本和原数据':'Factory-reset upgrade failed. The original runtime and data have been restored.'",
		"'恢复出厂升级完成，新版本服务运行正常':'Factory-reset upgrade complete. The new service is healthy.'",
	} {
		if !strings.Contains(source, expected) {
			t.Fatalf("factory-reset UI is missing bilingual status %q", expected)
		}
	}
	if !strings.Contains(source, "return translations[message]||failures[errorCode]||localizeEnglishValue(message)") {
		t.Fatal("specific bilingual factory-reset status must take precedence over its generic failure code")
	}
}
