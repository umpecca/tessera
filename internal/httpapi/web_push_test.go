package httpapi

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"tessera/internal/terminal"
	"tessera/web"
)

type pushTestClient struct {
	calls  int
	status int
	t      *testing.T
}

func (c *pushTestClient) Do(r *http.Request) (*http.Response, error) {
	c.calls++
	body, err := io.ReadAll(r.Body)
	if err != nil || len(body) == 0 || bytes.Contains(body, []byte("private-pane")) || r.Header.Get("Content-Encoding") != "aes128gcm" || !strings.HasPrefix(r.Header.Get("Authorization"), "vapid ") || r.Header.Get("TTL") != "300" {
		c.t.Error("missing encrypted payload or VAPID authorization")
	}
	if r.URL.Host != "web.push.apple.com" {
		c.t.Error("unexpected destination")
	}
	return &http.Response{StatusCode: c.status, Body: http.NoBody}, nil
}

func TestWebPushDelivery(t *testing.T) {
	ctx := context.Background()
	f := newAuthFixture(t, nil)
	sender := &pushTestClient{t: t, status: 201}
	push := &WebPush{client: sender}
	api := &API{Store: f.store, Push: push, WebFS: web.Files}
	mux := http.NewServeMux()
	api.Register(mux)
	gate := NewAuthHandler(mux, f.store, AuthOptions{Mode: AuthFile}).(*authGate)
	f.handler = gate
	cookie, _ := f.signIn("alice", "alice-password", true)
	if cookie == "" {
		t.Fatal("sign-in failed")
	}
	workspace, err := f.store.EnsureUserDefaultSession(ctx, "alice")
	if err != nil {
		t.Fatal(err)
	}
	other, err := f.store.EnsureUserDefaultSession(ctx, "bob")
	if err != nil {
		t.Fatal(err)
	}
	const url = "https://example.com/api/web-push"
	if r := f.do("GET", "https://example.com/push-worker.js", "", "", ""); r.Code != 200 || !strings.Contains(r.Header().Get("Content-Type"), "javascript") {
		t.Fatal("worker unavailable before login")
	}
	if r := f.do("GET", url, "", "", ""); r.Code != 401 {
		t.Fatal("anonymous access")
	}
	if r := f.do("GET", "/api/web-push", "", cookie, ""); r.Code != 403 {
		t.Fatal("insecure access")
	}
	private, public, err := f.store.PushKeys(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if r := f.do("GET", url, "", cookie, ""); r.Code != 200 || !strings.Contains(r.Body.String(), public) || strings.Contains(r.Body.String(), private) {
		t.Fatal("wrong public key response")
	}
	_, key, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	sub := webpush.Subscription{Endpoint: "https://web.push.apple.com/test-device", Keys: webpush.Keys{P256dh: key, Auth: base64.RawURLEncoding.EncodeToString(make([]byte, 16))}}
	call := func(method, owner string, want int) string {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"owner": owner, "subscription": sub, "commands": method == "PUT"})
		r := f.do(method, url, string(body), cookie, "")
		if r.Code != want {
			t.Fatalf("%s: %d %s", method, r.Code, r.Body.String())
		}
		return r.Body.String()
	}
	call("PUT", "bob", 403)
	call("PUT", "alice", 204)
	if !strings.Contains(call("POST", "alice", 200), `"enabled":true`) {
		t.Fatal("device not enabled")
	}
	send := func(workspace, kind string, want int) {
		t.Helper()
		push.deliver(ctx, api, gate, terminal.PushEvent{Workspace: workspace, Pane: "private-pane", Kind: kind})
		if sender.calls != want {
			t.Fatalf("deliveries = %d, want %d", sender.calls, want)
		}
	}
	send(other.ID, "notification", 0)
	send(workspace.ID, "command", 1)
	call("PATCH", "alice", 204)
	send(workspace.ID, "command", 1)
	send(workspace.ID, "notification", 2)
	prefs := func(apps, badges bool) {
		body, _ := json.Marshal(map[string]any{"owner": "alice", "applications": apps, "badges": badges})
		if r := f.do("PATCH", url, string(body), cookie, ""); r.Code != 204 {
			t.Fatal(r.Code)
		}
	}
	prefs(false, false)
	send(workspace.ID, "notification", 2)
	send(workspace.ID, "command", 2)
	status := call("POST", "alice", 200)
	if !strings.Contains(status, `"applications":false`) || !strings.Contains(status, `"badges":false`) {
		t.Fatal(status)
	}
	prefs(true, true)
	send(workspace.ID, "command", 2)
	call("DELETE", "alice", 204)
	send(workspace.ID, "notification", 2)
	call("PUT", "alice", 204)
	sender.status = 410
	send(workspace.ID, "notification", 3)
	send(workspace.ID, "notification", 3)
	call("PUT", "alice", 204)
	if _, err := f.store.RevokeAllSignIns(ctx, time.Now()); err != nil {
		t.Fatal(err)
	}
	send(workspace.ID, "notification", 3)
}

func TestWebPushSubscriptionValidation(t *testing.T) {
	for _, endpoint := range []string{"http://web.push.apple.com/test", "https://localhost/private", "https://web.push.apple.com@localhost/key", "https://web.push.apple.com:1234/key", "https://web.push.apple.com.example.com/device", "https://fcm.googleapis.com/other", "https://updates.push.services.mozilla.com/wpush/../admin"} {
		if pushEndpointAllowed(endpoint) {
			t.Errorf("accepted %s", endpoint)
		}
	}
	for _, endpoint := range []string{"https://web.push.apple.com/abc", "https://fcm.googleapis.com/fcm/send/device", "https://updates.push.services.mozilla.com/wpush/v2/device"} {
		if !pushEndpointAllowed(endpoint) {
			t.Errorf("rejected %s", endpoint)
		}
	}
	if validPushKeys(webpush.Keys{Auth: "bad", P256dh: "bad"}) {
		t.Fatal("accepted malformed keys")
	}
}

func TestWebPushTestTargetsOnlyRegisteredDevice(t *testing.T) {
	f := newAuthFixture(t, nil)
	sender := &pushTestClient{t: t, status: 201}
	api := &API{Store: f.store, Push: &WebPush{client: sender}, WebFS: web.Files}
	mux := http.NewServeMux()
	api.Register(mux)
	f.handler = NewAuthHandler(mux, f.store, AuthOptions{Mode: AuthFile})
	cookie, _ := f.signIn("alice", "alice-password", true)
	second, _ := f.signIn("alice", "alice-password", true)
	_, key, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	const url = "https://example.com/api/web-push"
	const endpoint = "https://web.push.apple.com/test-device"
	sub := webpush.Subscription{Endpoint: endpoint, Keys: webpush.Keys{P256dh: key, Auth: base64.RawURLEncoding.EncodeToString(make([]byte, 16))}}
	body, _ := json.Marshal(map[string]any{"owner": "alice", "subscription": sub})
	if r := f.do("PUT", url, string(body), cookie, ""); r.Code != 204 {
		t.Fatal(r.Code)
	}
	test := func(who, where string, want int) {
		t.Helper()
		// No keys are supplied. The server must use the registered keys.
		b, _ := json.Marshal(map[string]any{"owner": "alice", "test": true, "subscription": map[string]string{"endpoint": where}})
		if r := f.do("POST", url, string(b), who, ""); r.Code != want {
			t.Fatalf("got %d want %d: %s", r.Code, want, r.Body.String())
		}
	}
	test(second, endpoint, 404)
	test(cookie, endpoint+"-other", 404)
	test(cookie, endpoint, 202)
	test(cookie, endpoint, 429)
	if sender.calls != 1 {
		t.Fatalf("unexpected test sends: %d", sender.calls)
	}
	sender.status = 410
	if r := f.do("PUT", url, string(body), second, ""); r.Code != 204 {
		t.Fatal(r.Code)
	}
	test(second, endpoint, 410)
	test(second, endpoint, 404)
}
