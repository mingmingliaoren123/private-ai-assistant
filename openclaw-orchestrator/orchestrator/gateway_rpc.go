package orchestrator

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"runtime"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

type gatewayRPCFrame struct {
	Type    string          `json:"type"`
	ID      string          `json:"id,omitempty"`
	Event   string          `json:"event,omitempty"`
	OK      bool            `json:"ok,omitempty"`
	Payload json.RawMessage `json:"payload,omitempty"`
	Error   *struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

// gatewayCall uses the same authenticated WebSocket RPC surface as the native
// OpenClaw UI. It avoids spawning a full Node.js CLI for every small model
// operation and keeps secrets out of process arguments.
func (s *Service) gatewayCall(ctx context.Context, method string, params any) (json.RawMessage, error) {
	port := s.gatewayPortFromConfig()
	if port <= 0 {
		return nil, ErrUnavailable
	}
	dialer := websocket.Dialer{
		HandshakeTimeout: 5 * time.Second,
		NetDialContext: (&net.Dialer{
			Timeout:   5 * time.Second,
			KeepAlive: 15 * time.Second,
		}).DialContext,
		Proxy: nil,
	}
	conn, response, err := dialer.DialContext(ctx, fmt.Sprintf("ws://127.0.0.1:%d", port), http.Header{})
	if err != nil {
		if response != nil {
			return nil, fmt.Errorf("OpenClaw Gateway WebSocket connection failed (HTTP %d): %w", response.StatusCode, err)
		}
		return nil, fmt.Errorf("OpenClaw Gateway WebSocket connection failed: %w", err)
	}
	defer conn.Close()
	deadline := time.Now().Add(30 * time.Second)
	if contextDeadline, ok := ctx.Deadline(); ok {
		deadline = contextDeadline
	}
	_ = conn.SetReadDeadline(deadline)
	_ = conn.SetWriteDeadline(deadline)

	// The Gateway emits connect.challenge first. A local backend authenticated
	// with the shared token does not need a device signature, but consuming the
	// challenge keeps the handshake ordered exactly like the native clients.
	var challenge gatewayRPCFrame
	if err := conn.ReadJSON(&challenge); err != nil {
		return nil, fmt.Errorf("OpenClaw Gateway challenge failed: %w", err)
	}
	if challenge.Type != "event" || challenge.Event != "connect.challenge" {
		return nil, fmt.Errorf("%w: unexpected Gateway handshake frame", ErrInvalidResponse)
	}

	connectID := gatewayRequestID()
	connectParams := map[string]any{
		"minProtocol": 4,
		"maxProtocol": 4,
		"client": map[string]any{
			"id":          "gateway-client",
			"displayName": "A100 Private AI Assistant",
			"version":     "1.0.0",
			"platform":    runtime.GOOS,
			"mode":        "backend",
		},
		"caps":     []string{},
		"commands": []string{},
		"role":     "operator",
		"scopes":   []string{"operator.admin"},
	}
	if token := strings.TrimSpace(s.gatewayTokenFromConfig()); token != "" {
		connectParams["auth"] = map[string]any{"token": token}
	}
	if err := conn.WriteJSON(map[string]any{
		"type": "req", "id": connectID, "method": "connect", "params": connectParams,
	}); err != nil {
		return nil, fmt.Errorf("OpenClaw Gateway connect request failed: %w", err)
	}
	connected, err := readGatewayRPCResponse(conn, connectID)
	if err != nil {
		return nil, err
	}
	var hello struct {
		Type string `json:"type"`
	}
	if json.Unmarshal(connected, &hello) != nil || hello.Type != "hello-ok" {
		return nil, fmt.Errorf("%w: OpenClaw Gateway did not acknowledge the connection", ErrInvalidResponse)
	}

	requestID := gatewayRequestID()
	if params == nil {
		params = map[string]any{}
	}
	if err := conn.WriteJSON(map[string]any{
		"type": "req", "id": requestID, "method": method, "params": params,
	}); err != nil {
		return nil, fmt.Errorf("OpenClaw Gateway %s request failed: %w", method, err)
	}
	return readGatewayRPCResponse(conn, requestID)
}

// gatewayChannelStatus reads the in-memory connector state directly from the
// Gateway. In particular, this preserves activity timestamps that prove a
// channel is already handling messages without starting another Node.js CLI.
func (s *Service) gatewayChannelStatus(ctx context.Context, channel string) (map[string]any, error) {
	if s.channelStatusGatewayCall != nil {
		return s.channelStatusGatewayCall(ctx, channel)
	}
	raw, err := s.gatewayCall(ctx, "channels.status", map[string]any{
		"channel":   channel,
		"probe":     false,
		"timeoutMs": 3000,
	})
	if err != nil {
		return nil, err
	}
	var status map[string]any
	if err := json.Unmarshal(raw, &status); err != nil {
		return nil, fmt.Errorf("%w: OpenClaw channels.status: %v", ErrInvalidResponse, err)
	}
	return status, nil
}

func readGatewayRPCResponse(conn *websocket.Conn, requestID string) (json.RawMessage, error) {
	for {
		var frame gatewayRPCFrame
		if err := conn.ReadJSON(&frame); err != nil {
			return nil, fmt.Errorf("OpenClaw Gateway response failed: %w", err)
		}
		if frame.Type != "res" || frame.ID != requestID {
			continue
		}
		if !frame.OK {
			if frame.Error != nil {
				return nil, fmt.Errorf("OpenClaw Gateway %s: %s", frame.Error.Code, frame.Error.Message)
			}
			return nil, fmt.Errorf("%w: OpenClaw Gateway rejected the request", ErrInvalidResponse)
		}
		return frame.Payload, nil
	}
}

func gatewayRequestID() string {
	var data [12]byte
	if _, err := rand.Read(data[:]); err == nil {
		return hex.EncodeToString(data[:])
	}
	return fmt.Sprintf("sta100-%d", time.Now().UnixNano())
}

// WaitForGatewayRPC waits for the native Gateway control plane after the one
// operation that can legitimately require a model-flow restart: first-time
// installation or enablement of an external provider plugin.
func (s *Service) WaitForGatewayRPC(ctx context.Context) error {
	var lastErr error
	for {
		probeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		_, err := s.gatewayCall(probeCtx, "config.get", map[string]any{})
		cancel()
		if err == nil {
			return nil
		}
		lastErr = err
		select {
		case <-ctx.Done():
			return fmt.Errorf("OpenClaw Gateway did not become ready: %v: %w", lastErr, ctx.Err())
		case <-time.After(time.Second):
		}
	}
}
