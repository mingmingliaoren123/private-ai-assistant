package main

import (
	"net/http"
	"sort"
	"strings"
	"time"
)

// Only pending, in-memory drafts are exposed. A restart expires consent instead
// of silently restoring a pending send. No SMTP action occurs during creation.
func (m *mailAgentService) pruneMailDraftsLocked() {
	for id, draft := range m.drafts {
		if !draft.Sending && time.Now().After(draft.Expires) {
			delete(m.drafts, id)
		}
	}
}

func mailDraftGroup(id string, draft mailDraft) string {
	if draft.GroupID != "" {
		return draft.GroupID
	}
	return id
}

func (m *mailAgentService) mailDraftGroupSendingLocked(group string) bool {
	for id, draft := range m.drafts {
		if mailDraftGroup(id, draft) == group && draft.Sending {
			return true
		}
	}
	return false
}

func (m *mailAgentService) removeMailDraftGroupLocked(group string) []string {
	var removed []string
	for id, draft := range m.drafts {
		if mailDraftGroup(id, draft) == group {
			delete(m.drafts, id)
			removed = append(removed, id)
		}
	}
	return removed
}

func mailDraftView(id string, d mailDraft) map[string]any {
	return map[string]any{"id": id, "accountId": d.AccountID, "from": d.From, "to": d.To, "cc": d.Cc, "subject": d.Subject, "body": d.Body, "attachments": mailDraftAttachmentSummary(d.Attachments), "expiresAt": d.Expires.UTC().Format(time.RFC3339), "sending": d.Sending}
}

func (a *businessAPI) mailDraftRouter(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 {
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		a.mailAgent.mu.Lock()
		a.mailAgent.pruneMailDraftsLocked()
		items := make([]map[string]any, 0, len(a.mailAgent.drafts))
		for id, draft := range a.mailAgent.drafts {
			items = append(items, mailDraftView(id, draft))
		}
		a.mailAgent.mu.Unlock()
		sort.Slice(items, func(i, j int) bool { return items[i]["expiresAt"].(string) < items[j]["expiresAt"].(string) })
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, map[string]any{"drafts": items})
		return
	}
	if len(parts) == 1 {
		if !allowMutation(w, r, http.MethodDelete) {
			return
		}
		a.mailAgent.mu.Lock()
		defer a.mailAgent.mu.Unlock()
		if draft, ok := a.mailAgent.drafts[parts[0]]; ok && draft.Sending {
			writeAPIError(w, 409, "MAIL_SEND_IN_PROGRESS", "邮件正在发送，请勿重复操作")
			return
		}
		delete(a.mailAgent.drafts, parts[0])
		writeJSON(w, http.StatusOK, map[string]any{"cancelled": true})
		return
	}
	if len(parts) != 2 || parts[1] != "send" {
		writeAPIError(w, 404, "MAIL_DRAFT_NOT_FOUND", "邮件草稿不存在")
		return
	}
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	var req struct {
		Confirmed bool `json:"confirmed"`
	}
	if decodeJSONBody(w, r, &req) != nil {
		return
	}
	if !req.Confirmed {
		writeAPIError(w, 409, "MAIL_USER_CONFIRMATION_REQUIRED", "邮件尚未发送，请在邮箱智能体中查看草稿并点击“确认发送”")
		return
	}
	id := strings.TrimSpace(parts[0])
	a.mailAgent.mu.Lock()
	a.mailAgent.pruneMailDraftsLocked()
	draft, found := a.mailAgent.drafts[id]
	if !found {
		a.mailAgent.mu.Unlock()
		writeAPIError(w, 400, "MAIL_CONFIRMATION_INVALID", "发送确认已过期或无效，请重新生成草稿")
		return
	}
	group := mailDraftGroup(id, draft)
	if a.mailAgent.mailDraftGroupSendingLocked(group) {
		a.mailAgent.mu.Unlock()
		writeAPIError(w, 409, "MAIL_SEND_IN_PROGRESS", "邮件正在发送，请勿重复操作")
		return
	}
	draft.Sending = true
	a.mailAgent.drafts[id] = draft
	a.mailAgent.mu.Unlock()
	// Validation failures remain reviewable. Once SMTP is attempted, consume the
	// draft even if the outcome is uncertain; never retry an external send blindly.
	attempted := false
	defer func() {
		a.mailAgent.mu.Lock()
		defer a.mailAgent.mu.Unlock()
		if attempted {
			a.mailAgent.removeMailDraftGroupLocked(group)
		} else {
			draft.Sending = false
			a.mailAgent.drafts[id] = draft
		}
	}()
	finish, ok := a.mailAgent.beginAccountTask(draft.AccountID)
	if !ok {
		writeAPIError(w, 409, "MAIL_ACCOUNT_BUSY", "该邮箱账号正在修改，请稍后重试")
		return
	}
	defer finish()
	account, err := a.mailAgent.account(r.Context(), draft.AccountID)
	if err != nil {
		writeAPIError(w, 404, "MAIL_ACCOUNT_NOT_FOUND", "邮箱账号不存在")
		return
	}
	if !account.Enabled {
		writeAPIError(w, 409, "MAIL_ACCOUNT_DISABLED", "邮箱账号已禁用")
		return
	}
	if !strings.EqualFold(account.Address, draft.From) {
		writeAPIError(w, 409, "MAIL_CONFIRMATION_MISMATCH", "发件账号已变更，请重新生成草稿")
		return
	}
	secret, ok := a.mailAgent.readSecrets()[account.ID]
	if !ok {
		writeAPIError(w, 400, "MAIL_SECRET_REQUIRED", "请先在安全凭据弹窗保存密码或授权码")
		return
	}
	if draft.Hash != mailDraftHash(draft.AccountID, draft.To, draft.Cc, draft.Subject, draft.Body, draft.Attachments) {
		writeAPIError(w, 400, "MAIL_CONFIRMATION_INVALID", "邮件草稿内容校验失败，请重新创建草稿")
		return
	}
	for _, attachment := range draft.Attachments {
		if err := verifyMailAttachment(attachment); err != nil {
			writeAPIError(w, 400, "MAIL_ATTACHMENT_CHANGED", err.Error())
			return
		}
	}
	settings := EmailSettings{Host: account.SMTPHost, Port: account.SMTPPort, Security: account.SMTPSecurity, Username: account.Username, Password: mailCredential(account, secret), FromEmail: account.Address, FromName: account.Label}
	attempted = true
	delivery, err := sendSMTPMessageWithAttachmentsContext(r.Context(), settings, draft.To, draft.Cc, draft.Subject, draft.Body, draft.Attachments)
	if err != nil {
		writeAPIError(w, 502, "MAIL_SEND_UNCERTAIN", "发送未能确认完成，请先检查邮箱的已发送记录及收件情况，再决定是否重新起草；系统不会自动重发")
		return
	}
	// Remove before responding so a concurrent refresh cannot reload old revisions.
	a.mailAgent.mu.Lock()
	removed := a.mailAgent.removeMailDraftGroupLocked(group)
	a.mailAgent.mu.Unlock()
	writeJSON(w, 200, map[string]any{"sent": true, "accountId": account.ID, "deliveryStatus": "accepted_by_smtp", "messageId": delivery.MessageID, "removedDraftIds": removed})
}
