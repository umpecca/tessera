package httpapi

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"tessera/internal/store"
)

func TestNormalizeTN3270TargetDefaultsPortByTLS(t *testing.T) {
	for _, test := range []struct {
		raw  string
		tls  bool
		want string
	}{
		{"MVS.example.com", false, "mvs.example.com:23"},
		{"mvs.example.com", true, "mvs.example.com:992"},
		{"tn3270://10.0.0.5:3270", false, "10.0.0.5:3270"},
		{"[2001:db8::1]:2023", true, "[2001:db8::1]:2023"},
	} {
		got, err := normalizeTN3270Target(test.raw, test.tls)
		if err != nil || got != test.want {
			t.Errorf("normalizeTN3270Target(%q, %v) = %q, %v; want %q", test.raw, test.tls, got, err, test.want)
		}
	}
	for _, raw := range []string{"", "vnc://host", "user@host", "host/path", "host:0", "2001:db8::1"} {
		if _, err := normalizeTN3270Target(raw, false); err == nil {
			t.Errorf("normalizeTN3270Target(%q) accepted an invalid target", raw)
		}
	}
}

func TestTN3270CapabilityIsConsumedOnceAndClosedWhenUnclaimed(t *testing.T) {
	manager := &tn3270ProxyManager{life: time.Hour, capabilities: make(map[string]tn3270Capability)}
	local, remote := net.Pipe()
	defer remote.Close()
	id, err := manager.create(local)
	if err != nil {
		t.Fatal(err)
	}
	if connection, ok := manager.consume(id); !ok || connection != local {
		t.Fatalf("consume = %v, %v", connection, ok)
	}
	if _, ok := manager.consume(id); ok {
		t.Fatal("capability was usable twice")
	}
	local.Close()

	manager.life = 10 * time.Millisecond
	local, remote = net.Pipe()
	id, _ = manager.create(local)
	// The unclaimed connection is closed, which the other end sees as EOF.
	_ = remote.SetReadDeadline(time.Now().Add(2 * time.Second))
	if _, err := remote.Read(make([]byte, 1)); err == nil {
		t.Fatal("unclaimed connection stayed open")
	}
	if _, ok := manager.consume(id); ok {
		t.Fatal("expired capability was accepted")
	}
}

func newTN3270TestAPI(t *testing.T) *API {
	t.Helper()
	st, err := store.Open(context.Background(), filepath.Join(t.TempDir(), "tn3270.sqlite3"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { st.Close() })
	if _, err := st.LoadDefaultWorkspace(context.Background(), ""); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	return &API{Store: st}
}

func createTN3270Proxy(api *API, body string) (*httptest.ResponseRecorder, map[string]any) {
	response := httptest.NewRecorder()
	api.tn3270ProxyCreate(response, httptest.NewRequest(http.MethodPost, "/api/tn3270-proxy", strings.NewReader(body)))
	var decoded map[string]any
	_ = json.NewDecoder(bytes.NewReader(response.Body.Bytes())).Decode(&decoded)
	return response, decoded
}

func TestTN3270ProxyCreateChecksWorkspaceTargetAndReachability(t *testing.T) {
	api := newTN3270TestAPI(t)
	if response, _ := createTN3270Proxy(api, `{"workspaceId":"other","target":"127.0.0.1:1"}`); response.Code != http.StatusNotFound {
		t.Fatalf("unknown workspace status = %d", response.Code)
	}
	if response, _ := createTN3270Proxy(api, `{"workspaceId":"default","target":"user@host"}`); response.Code != http.StatusBadRequest {
		t.Fatalf("invalid target status = %d", response.Code)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closed := listener.Addr().String()
	listener.Close()
	response, body := createTN3270Proxy(api, `{"workspaceId":"default","target":"`+closed+`"}`)
	if response.Code != http.StatusBadGateway || !strings.Contains(body["error"].(string), "could not connect") {
		t.Fatalf("unreachable host = %d %v", response.Code, body)
	}
}

func TestTN3270ProxyConnectRejectsOriginProtocolAndCapability(t *testing.T) {
	api := &API{}
	for _, test := range []struct {
		origin, protocol string
		want             int
	}{
		{"http://other.test", "binary", http.StatusForbidden},
		{"", "", http.StatusBadRequest},
		{"", "binary", http.StatusNotFound},
	} {
		request := httptest.NewRequest(http.MethodGet, "http://tessera.test/api/tn3270-proxy/connect?session=missing", nil)
		if test.origin != "" {
			request.Header.Set("Origin", test.origin)
		}
		if test.protocol != "" {
			request.Header.Set("Sec-WebSocket-Protocol", test.protocol)
		}
		response := httptest.NewRecorder()
		api.tn3270ProxyConnect(response, request)
		if response.Code != test.want {
			t.Errorf("origin %q protocol %q status = %d, want %d", test.origin, test.protocol, response.Code, test.want)
		}
	}
}

// echoHost answers each read with "echo:" and the bytes, like a host that
// replies to every record.
func echoHost(t *testing.T, listener net.Listener) {
	t.Helper()
	go func() {
		for {
			connection, err := listener.Accept()
			if err != nil {
				return
			}
			go func() {
				defer connection.Close()
				buffer := make([]byte, 1024)
				for {
					count, err := connection.Read(buffer)
					if err != nil {
						return
					}
					if _, err := connection.Write(append([]byte("echo:"), buffer[:count]...)); err != nil {
						return
					}
				}
			}()
		}
	}()
}

func untrustedTLSListener(t *testing.T) net.Listener {
	t.Helper()
	// A throwaway HTTPS test server supplies a certificate no system trusts.
	certificateSource := httptest.NewTLSServer(http.NotFoundHandler())
	certificate := certificateSource.TLS.Certificates[0]
	certificateSource.Close()
	listener, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{Certificates: []tls.Certificate{certificate}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })
	echoHost(t, listener)
	return listener
}

func TestTN3270ProxyRelaysPlainAndTLSHosts(t *testing.T) {
	api := newTN3270TestAPI(t)
	server := httptest.NewServer(http.HandlerFunc(api.tn3270ProxyConnect))
	defer server.Close()

	plain, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer plain.Close()
	echoHost(t, plain)
	secure := untrustedTLSListener(t)

	relay := func(body string) {
		t.Helper()
		response, created := createTN3270Proxy(api, body)
		if response.Code != http.StatusCreated {
			t.Fatalf("create = %d %v", response.Code, created)
		}
		path := created["path"].(string)
		id := strings.TrimPrefix(path, "/api/tn3270-proxy/connect?session=")
		dialer := *websocket.DefaultDialer
		dialer.Subprotocols = []string{"binary"}
		connection, _, err := dialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"?session="+id, http.Header{"Origin": []string{server.URL}})
		if err != nil {
			t.Fatalf("dial: %v", err)
		}
		defer connection.Close()
		record := []byte{0x7d, 0x40, 0x40, 0xff, 0xef}
		if err := connection.WriteMessage(websocket.BinaryMessage, record); err != nil {
			t.Fatalf("write: %v", err)
		}
		messageType, message, err := connection.ReadMessage()
		if err != nil || messageType != websocket.BinaryMessage || !bytes.Equal(message, append([]byte("echo:"), record...)) {
			t.Fatalf("relay = %d %q %v", messageType, message, err)
		}
		// A capability opens one WebSocket only.
		if _, response, err := dialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"?session="+id, http.Header{"Origin": []string{server.URL}}); err == nil || response.StatusCode != http.StatusNotFound {
			t.Fatalf("second dial = %v", err)
		}
	}

	relay(`{"workspaceId":"default","target":"` + plain.Addr().String() + `"}`)

	response, body := createTN3270Proxy(api, `{"workspaceId":"default","target":"`+secure.Addr().String()+`","tls":true}`)
	if response.Code != http.StatusBadGateway || !strings.Contains(body["error"].(string), "not trusted") {
		t.Fatalf("untrusted TLS = %d %v", response.Code, body)
	}
	// Skipping verification is the pane's explicit per-connection choice.
	relay(`{"workspaceId":"default","target":"` + secure.Addr().String() + `","tls":true,"insecureTls":true}`)
}
