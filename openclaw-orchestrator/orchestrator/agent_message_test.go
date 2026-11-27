package orchestrator

import (
	"testing"
)

func TestAgentMessageArgsUseOpenClawSixEightMessageOption(t *testing.T) {
	args := agentMessageArgs("mail_reader", "minimax/MiniMax-M3", "summarize unread mail", "a100-mail-reader")

	if argumentIndex(args, "--message-file") >= 0 {
		t.Fatalf("agent message args still use unsupported --message-file: %v", args)
	}
	messageIndex := argumentIndex(args, "--message")
	if messageIndex < 0 || messageIndex+1 >= len(args) || args[messageIndex+1] != "summarize unread mail" {
		t.Fatalf("agent message args do not pass content through --message: %v", args)
	}
	sessionIndex := argumentIndex(args, "--session-key")
	if sessionIndex < 0 || sessionIndex+1 >= len(args) || args[sessionIndex+1] != "a100-mail-reader" {
		t.Fatalf("agent message args do not preserve the Mail Agent session key: %v", args)
	}
}

func argumentIndex(args []string, target string) int {
	for index, arg := range args {
		if arg == target {
			return index
		}
	}
	return -1
}

func TestAgentMessageTimeoutIsScopedToMailReader(t *testing.T) {
	for _, tc := range []struct {
		agentID string
		want    string
	}{
		{"mail_reader", "600"},
		{"main", "300"},
		{"other-agent", "300"},
	} {
		t.Run(tc.agentID, func(t *testing.T) {
			args := agentMessageArgs(tc.agentID, "", "hello", "test-session")
			index := argumentIndex(args, "--timeout")
			if index < 0 || index+1 >= len(args) || args[index+1] != tc.want {
				t.Fatalf("timeout for %s: %v, want %s seconds", tc.agentID, args, tc.want)
			}
		})
	}
}
