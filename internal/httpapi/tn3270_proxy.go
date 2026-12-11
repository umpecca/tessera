package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"sync"
	"time"
)

// TN3270 panes reach a mainframe (or Hercules) host through the Tessera
// server: browsers cannot open raw TCP, let alone TLS to an arbitrary port,
// so the server dials the host, does any TLS itself and relays the telnet
// byte stream over a binary WebSocket. The 3270 emulation lives in the
// browser (web/tn3270-*.mjs); this side never interprets the stream.
//
// The host is dialled when the pane asks for a capability, not when the
// WebSocket opens: a browser can't read why an upgrade failed, and "the
// certificate is not trusted" is worth showing. The open connection waits
// for its WebSocket for a short while, then is closed.
const (
	tn3270CapabilityLife = 30 * time.Second
	tn3270ConnectTimeout = 10 * time.Second
	tn3270ClientMaxBytes = 1 << 20
	tn3270DefaultPort    = 23
	tn3270DefaultTLSPort = 992
)

type tn3270ProxyManager struct {
	mu           sync.Mutex
	life         time.Duration
	capabilities map[string]tn3270Capability
}

type tn3270Capability struct {
	connection net.Conn
	timer      *time.Timer
}

type tn3270ProxyCreateRequest struct {
	WorkspaceID string `json:"workspaceId"`
	Target      string `json:"target"`
	TLS         bool   `json:"tls"`
	InsecureTLS bool   `json:"insecureTls"`
}

func (a *API) tn3270Manager() *tn3270ProxyManager {
	a.tn3270ProxyOnce.Do(func() {
		a.tn3270Proxy = &tn3270ProxyManager{life: tn3270CapabilityLife, capabilities: make(map[string]tn3270Capability)}
	})
	return a.tn3270Proxy
}

// create holds connection for its WebSocket under a new capability ID.
func (m *tn3270ProxyManager) create(connection net.Conn) (string, error) {
	var token [24]byte
	if _, err := rand.Read(token[:]); err != nil {
		return "", err
	}
	id := hex.EncodeToString(token[:])
	m.mu.Lock()
	defer m.mu.Unlock()
	m.capabilities[id] = tn3270Capability{
		connection: connection,
		timer: time.AfterFunc(m.life, func() {
			if unclaimed, ok := m.consume(id); ok {
				_ = unclaimed.Close()
			}
		}),
	}
	return id, nil
}

// consume hands over the connection for id, once.
func (m *tn3270ProxyManager) consume(id string) (net.Conn, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	capability, ok := m.capabilities[id]
	if !ok {
		return nil, false
	}
	delete(m.capabilities, id)
	capability.timer.Stop()
	return capability.connection, true
}

func normalizeTN3270Target(raw string, useTLS bool) (string, error) {
	port := tn3270DefaultPort
	if useTLS {
		port = tn3270DefaultTLSPort
	}
	return normalizeRemoteTarget(raw, "tn3270", "TN3270", port)
}

func (a *API) tn3270ProxyCreate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		methodNotAllowed(w, http.MethodPost)
		return
	}
	var request tn3270ProxyCreateRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid TN3270 proxy request")
		return
	}
	if request.WorkspaceID == "" {
		request.WorkspaceID = "default"
	}
	if !a.workspaceAllowed(r.Context(), request.WorkspaceID) {
		writeError(w, http.StatusNotFound, "unknown session")
		return
	}
	target, err := normalizeTN3270Target(request.Target, request.TLS)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	connection, err := dialTN3270(r.Context(), target, request.TLS, request.TLS && request.InsecureTLS)
	if err != nil {
		writeError(w, http.StatusBadGateway, err.Error())
		return
	}
	id, err := a.tn3270Manager().create(connection)
	if err != nil {
		_ = connection.Close()
		writeError(w, http.StatusInternalServerError, "could not create TN3270 proxy")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"path":   "/api/tn3270-proxy/connect?session=" + url.QueryEscape(id),
		"target": target,
		"tls":    request.TLS,
	})
}

func (a *API) tn3270ProxyConnect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w, http.MethodGet)
		return
	}
	if !sameOriginWebSocket(r) {
		writeError(w, http.StatusForbidden, "TN3270 websocket origin is not allowed")
		return
	}
	if !requestedWebSocketProtocol(r, "binary") {
		writeError(w, http.StatusBadRequest, "TN3270 websocket requires the binary protocol")
		return
	}
	connection, ok := a.tn3270Manager().consume(r.URL.Query().Get("session"))
	if !ok {
		writeError(w, http.StatusNotFound, "TN3270 proxy session is unknown or expired")
		return
	}
	relayBinaryWebSocket(w, r, connection, "TN3270", tn3270ClientMaxBytes)
}

// dialTN3270 connects to target and, for TLS, completes the handshake, so
// every failure is known before the pane opens its WebSocket.
func dialTN3270(ctx context.Context, target string, useTLS, insecureTLS bool) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(ctx, tn3270ConnectTimeout)
	defer cancel()
	connection, err := (&net.Dialer{KeepAlive: 30 * time.Second}).DialContext(ctx, "tcp", target)
	if err != nil {
		return nil, errors.New("could not connect to TN3270 target")
	}
	if !useTLS {
		return connection, nil
	}
	host, _, _ := net.SplitHostPort(target)
	client := tls.Client(connection, &tls.Config{
		ServerName:         host,
		InsecureSkipVerify: insecureTLS, // #nosec G402 -- explicit per-connection user choice, off by default
		MinVersion:         tls.VersionTLS12,
	})
	if err := client.HandshakeContext(ctx); err != nil {
		_ = connection.Close()
		reason := "TLS handshake with TN3270 target failed"
		var verifyErr *tls.CertificateVerificationError
		if errors.As(err, &verifyErr) {
			reason = "TN3270 target certificate is not trusted: " + verifyErr.Err.Error()
		}
		if len(reason) > 300 {
			reason = reason[:300]
		}
		return nil, errors.New(reason)
	}
	return client, nil
}
