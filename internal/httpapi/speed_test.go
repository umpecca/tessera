package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"tessera/internal/version"
)

func speedHandler() http.Handler {
	mux := http.NewServeMux()
	(&API{}).Register(mux)
	return NewCompressionHandler(mux)
}

func TestSpeedAuthentication(t *testing.T) {
	f := newAuthFixture(t, nil)
	for _, path := range []string{"ping", "download?bytes=1", "upload", "ws"} {
		method := http.MethodGet
		if path == "upload" {
			method = http.MethodPost
		}
		if code := f.do(method, "/api/speed-test/"+path, "", "", "").Code; code != http.StatusUnauthorized {
			t.Errorf("%s status %d", path, code)
		}
	}
	cookie, _ := f.signIn("alice", "alice-password", false)
	if w := f.do("GET", "/api/speed-test/ping", "", cookie, ""); w.Code != 200 || !strings.Contains(w.Body.String(), version.Version) || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("ping %v %s", w.Header(), w.Body)
	}
}

func TestSpeedDownload(t *testing.T) {
	h := speedHandler()
	get := func(method, size string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/api/speed-test/download?bytes="+size, nil)
		req.Header.Set("Accept-Encoding", "gzip")
		h.ServeHTTP(w, req)
		return w
	}
	for _, size := range []string{"", "0", "-1", "1.2", "67108865"} {
		if get("GET", size).Code != 400 {
			t.Errorf("accepted %q", size)
		}
	}
	if get("HEAD", "67108864").Header().Get("Content-Length") != "67108864" {
		t.Fatal("cap not accepted")
	}
	w := get("GET", "65536")
	if w.Code != 200 || w.Body.Len() != 65536 || w.Header().Get("Content-Encoding") != "" ||
		w.Header().Get("Content-Type") != "application/octet-stream" || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("download %d %v %d", w.Code, w.Header(), w.Body.Len())
	}
	if bytes.Equal(w.Body.Bytes(), get("GET", "65536").Body.Bytes()) {
		t.Fatal("repeated payload")
	}
}

type speedZeros struct{}

func (speedZeros) Read(p []byte) (int, error) { clear(p); return len(p), nil }

func TestSpeedUpload(t *testing.T) {
	h := speedHandler()
	for _, size := range []int64{31, speedTransferLimit, speedTransferLimit + 1} {
		req := httptest.NewRequest("POST", "/api/speed-test/upload", io.LimitReader(speedZeros{}, size))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if size > speedTransferLimit {
			if w.Code != 413 {
				t.Errorf("oversize status %d", w.Code)
			}
			continue
		}
		var body struct {
			Bytes     int64
			ReceiveMs *float64
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &body) != nil || body.Bytes != size || body.ReceiveMs == nil || *body.ReceiveMs < 0 {
			t.Fatalf("upload %d %s", w.Code, w.Body)
		}
	}
}

func TestSpeedEcho(t *testing.T) {
	server := httptest.NewServer(speedHandler())
	defer server.Close()
	url := "ws" + strings.TrimPrefix(server.URL, "http") + "/api/speed-test/ws"
	if conn, resp, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {"https://other.example"}}); err == nil {
		conn.Close()
		t.Fatal("accepted cross-origin request")
	} else if resp == nil || resp.StatusCode != 403 {
		t.Fatal(err)
	}
	conn, _, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {server.URL}})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetReadDeadline(time.Now().Add(3 * time.Second))
	for _, kind := range []int{websocket.BinaryMessage, websocket.TextMessage} {
		if err := conn.WriteMessage(kind, []byte("ping")); err != nil {
			t.Fatal(err)
		}
		got, p, err := conn.ReadMessage()
		if err != nil || got != kind || string(p) != "ping" {
			t.Fatalf("echo %d %q %v", got, p, err)
		}
	}
}
