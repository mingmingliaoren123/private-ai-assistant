package main

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"openclaw-orchestrator/orchestrator"
)

const maxAssistantAttachmentSize = 25 << 20

func (a *businessAPI) uploadAssistantAttachment(w http.ResponseWriter, r *http.Request) {
	if !allowMutation(w, r, http.MethodPost) {
		return
	}
	if a.store == nil {
		writeAPIError(w, http.StatusInternalServerError, "ATTACHMENT_STORE_UNAVAILABLE", "附件存储不可用")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAssistantAttachmentSize+1024*1024)
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		writeAPIError(w, http.StatusBadRequest, "ATTACHMENT_UPLOAD_INVALID", "附件上传内容无效或超过 25 MB")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "ATTACHMENT_FILE_REQUIRED", "请选择要上传的附件")
		return
	}
	defer file.Close()
	name := strings.TrimSpace(filepath.Base(header.Filename))
	if name == "" || name == "." || name == string(filepath.Separator) {
		name = "attachment"
	}
	if header.Size > maxAssistantAttachmentSize {
		writeAPIError(w, http.StatusRequestEntityTooLarge, "ATTACHMENT_TOO_LARGE", "单个附件不能超过 25 MB")
		return
	}

	root := filepath.Join(filepath.Dir(a.store.path), "attachments")
	if err := os.MkdirAll(root, 0o700); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "ATTACHMENT_STORE_FAILED", "附件目录创建失败")
		return
	}
	var randomID [12]byte
	if _, err := rand.Read(randomID[:]); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "ATTACHMENT_ID_FAILED", "附件标识生成失败")
		return
	}
	ext := filepath.Ext(name)
	path := filepath.Join(root, fmt.Sprintf("att-%d-%s%s", time.Now().UnixNano(), hex.EncodeToString(randomID[:]), ext))
	dst, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "ATTACHMENT_STORE_FAILED", "附件保存失败")
		return
	}
	cleanup := true
	defer func() {
		_ = dst.Close()
		if cleanup {
			_ = os.Remove(path)
		}
	}()
	written, err := io.CopyN(dst, file, maxAssistantAttachmentSize+1)
	if err != nil && err != io.EOF {
		writeAPIError(w, http.StatusBadRequest, "ATTACHMENT_UPLOAD_FAILED", "附件读取失败")
		return
	}
	if written > maxAssistantAttachmentSize {
		writeAPIError(w, http.StatusRequestEntityTooLarge, "ATTACHMENT_TOO_LARGE", "单个附件不能超过 25 MB")
		return
	}
	if err := dst.Close(); err != nil {
		writeAPIError(w, http.StatusInternalServerError, "ATTACHMENT_STORE_FAILED", "附件保存失败")
		return
	}
	cleanup = false
	mimeType := strings.TrimSpace(header.Header.Get("Content-Type"))
	if mimeType == "" || mimeType == "application/octet-stream" {
		mimeType = mime.TypeByExtension(ext)
	}
	if mimeType == "" {
		mimeType = "application/octet-stream"
	}
	writeJSON(w, http.StatusOK, map[string]any{"attachment": orchestrator.MessageAttachment{Name: name, Path: path, Mime: mimeType, Size: written}})
}
