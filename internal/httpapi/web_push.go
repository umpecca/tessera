package httpapi

import (
	"context"
	"crypto/ecdh"
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"tessera/internal/store"
	"tessera/internal/terminal"
)

// WebPush runs one bounded delivery queue for the lifetime of the server,
// including across listener reloads. No terminal lock is held during delivery.
type WebPush struct {
	cancel context.CancelFunc
	done   chan struct{}
	client webpush.HTTPClient
}

func (p *WebPush) Start(api *API, authenticated http.Handler) {
	gate := authenticated.(*authGate)
	ctx, cancel := context.WithCancel(context.Background())
	p.cancel = cancel
	p.done = make(chan struct{})
	p.client = &http.Client{
		Timeout:       8 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	events := make(chan terminal.PushEvent, 64)
	api.Terminals.Push = events
	go func() {
		defer close(p.done)
		for {
			select {
			case <-ctx.Done():
				return
			case event := <-events:
				if ctx.Err() != nil {
					return
				}
				p.deliver(ctx, api, gate, event)
			}
		}
	}()
}

func (p *WebPush) Stop() {
	if p != nil && p.cancel != nil {
		p.cancel()
		<-p.done
	}
}

// Subscriptions are supplied by clients. Only accept known HTTPS push
// services, never arbitrary URLs, credentials, ports or redirects.
func pushEndpointAllowed(endpoint string) bool {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Fragment != "" || u.RawQuery != "" ||
		len(endpoint) > 4096 || strings.Contains(u.Path, "..") {
		return false
	}
	switch u.Host {
	case "web.push.apple.com":
		return len(u.Path) > 1 && !strings.Contains(u.Path[1:], "/")
	case "fcm.googleapis.com":
		return strings.HasPrefix(u.Path, "/fcm/send/")
	case "updates.push.services.mozilla.com":
		return strings.HasPrefix(u.Path, "/wpush/")
	}
	return false
}

func validPushKeys(keys webpush.Keys) bool {
	auth, err := base64.RawURLEncoding.DecodeString(keys.Auth)
	if err != nil || len(auth) != 16 {
		return false
	}
	key, err := base64.RawURLEncoding.DecodeString(keys.P256dh)
	if err != nil {
		return false
	}
	_, err = ecdh.P256().NewPublicKey(key)
	return err == nil
}

func (a *API) webPush(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	w.Header().Set("Cache-Control", "no-store")
	signIn, ok := ctx.Value(signInKey{}).(store.SignIn)
	if !ok || signIn.ID == "" || !requestIsHTTPS(r) || !requestOriginAllowed(r) {
		writeError(w, 403, "Web Push requires a signed-in HTTPS connection")
		return
	}
	if a.Push == nil {
		writeError(w, 503, "Web Push unavailable")
		return
	}
	if r.Method == http.MethodGet {
		_, key, err := a.Store.PushKeys(ctx)
		if err != nil {
			writeError(w, 500, "could not load push key")
			return
		}
		writeJSON(w, 200, map[string]string{"publicKey": key, "device": secretHash("push:" + signIn.ID)})
		return
	}
	if r.Method != http.MethodPatch && r.Method != http.MethodPut && r.Method != http.MethodDelete && r.Method != http.MethodPost {
		methodNotAllowed(w, "GET, POST, PUT, PATCH, DELETE")
		return
	}
	var d struct {
		Owner        string               `json:"owner"`
		Subscription webpush.Subscription `json:"subscription"`
		store.PushPreferences
		Test bool `json:"test"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&d) != nil || (r.Method != http.MethodPatch && !pushEndpointAllowed(d.Subscription.Endpoint)) {
		writeError(w, 400, "invalid or unsupported push subscription")
		return
	}
	if !a.userAllowed(ctx, d.Owner) || d.Owner == "" {
		writeError(w, 403, "workspace unavailable")
		return
	}
	var err error
	switch r.Method {
	case http.MethodPatch:
		err = a.Store.SetPushPreferences(ctx, signIn.ID, d.Owner, d.PushPreferences)
	case http.MethodPost:
		// Keep capability URLs out of access logs and query strings.
		device, enabled, loadErr := a.Store.PushDevice(ctx, signIn.ID, d.Owner, d.Subscription.Endpoint)
		if loadErr != nil {
			writeError(w, 500, "could not check device")
			return
		}
		if d.Test {
			if !enabled {
				writeError(w, 404, "device is not subscribed")
				return
			}
			a.testWebPush(w, r, device)
			return
		}
		writeJSON(w, 200, map[string]bool{"enabled": enabled, "commands": device.Commands, "applications": device.Applications, "badges": device.Badges})
		return
	case http.MethodPut:
		if !validPushKeys(d.Subscription.Keys) {
			writeError(w, 400, "invalid subscription keys")
			return
		}
		err = a.Store.SetPushDevice(ctx, store.PushDevice{Owner: d.Owner, SignIn: signIn, Subscription: d.Subscription, Commands: d.Commands != nil && *d.Commands,
			Applications: d.Applications == nil || *d.Applications, Badges: d.Badges == nil || *d.Badges})
	case http.MethodDelete:
		err = a.Store.RemovePushDevice(ctx, signIn.ID, d.Subscription.Endpoint)
	}
	if err != nil {
		writeError(w, 500, "could not access push preferences")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (p *WebPush) deliver(ctx context.Context, a *API, gate *authGate, event terminal.PushEvent) {
	devices, err := a.Store.PushDevices(ctx, event.Workspace, event.Kind == "command", time.Now())
	if err != nil || len(devices) == 0 {
		return
	}
	private, public, err := a.Store.PushKeys(ctx)
	if err != nil {
		return
	}
	for _, d := range devices {
		if ctx.Err() != nil {
			return
		}
		userCtx := context.WithValue(context.WithValue(ctx, gateKey{}, gate), signInKey{}, d.SignIn)
		if !gate.accountCurrent(ctx, d.SignIn) || !a.userAllowed(userCtx, d.Owner) || !pushEndpointAllowed(d.Subscription.Endpoint) {
			continue
		}
		status := p.send(ctx, a.Store, d, event, private, public)
		if status >= 300 && status != 410 && ctx.Err() == nil {
			log.Printf("Web Push delivery failed (HTTP %d)", status)
		}
	}
}

func (a *API) testWebPush(w http.ResponseWriter, r *http.Request, d store.PushDevice) {
	ctx := r.Context()
	ok, err := a.Store.ClaimPushTest(ctx, d, time.Now())
	if err != nil {
		writeError(w, 500, "could not start test")
		return
	}
	if !ok {
		writeError(w, 429, "wait ten seconds before another test")
		return
	}
	private, public, err := a.Store.PushKeys(ctx)
	if err != nil {
		writeError(w, 500, "could not load push key")
		return
	}
	switch a.Push.send(ctx, a.Store, d, terminal.PushEvent{Kind: "test"}, private, public) {
	case http.StatusAccepted:
		w.WriteHeader(http.StatusAccepted)
	case http.StatusGone:
		writeError(w, 410, "subscription expired")
	default:
		writeError(w, 502, "push service did not accept the test")
	}
}

func (p *WebPush) send(ctx context.Context, st *store.Store, d store.PushDevice, event terminal.PushEvent, private, public string) int {
	data, _ := json.Marshal(map[string]any{
		"user": d.Owner, "session": event.Workspace, "pane": event.Pane,
		"kind": event.Kind, "failed": event.Failed, "badges": d.Badges, "device": secretHash("push:" + d.SignIn.ID),
	})
	response, err := webpush.SendNotificationWithContext(ctx, data, &d.Subscription, &webpush.Options{
		HTTPClient: p.client, Subscriber: "https://github.com/umpecca/tessera",
		VAPIDPrivateKey: private, VAPIDPublicKey: public, TTL: 300,
	})
	if err != nil {
		return http.StatusBadGateway
	}
	response.Body.Close()
	switch {
	case response.StatusCode == http.StatusNotFound || response.StatusCode == http.StatusGone:
		_ = st.RemovePushDevice(ctx, d.SignIn.ID, d.Subscription.Endpoint)
		return http.StatusGone
	case response.StatusCode >= 200 && response.StatusCode < 300:
		return http.StatusAccepted
	default:
		return response.StatusCode
	}
}
