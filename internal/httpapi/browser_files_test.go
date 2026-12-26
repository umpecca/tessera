package httpapi

import (
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBrowserHostHTML(t *testing.T) {
	dir := t.TempDir()
	site := filepath.Join(dir, "site")
	if err := os.MkdirAll(filepath.Join(site, "assets"), 0700); err != nil {
		t.Fatal(err)
	}
	write := func(name, body string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(site, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("my #1.HTML", `<link href="assets/style.css">first`)
	write("assets/style.css", "body{color:red}")
	write("../outside.js", "private")
	write(".hidden.js", "hidden")
	write("notes.txt", "private")
	if err := os.Symlink("../outside.js", filepath.Join(site, "link.js")); err != nil {
		t.Fatal(err)
	}
	api := &API{}
	create := func(target string) *httptest.ResponseRecorder {
		body, _ := json.Marshal(browserProxyCreateRequest{Target: target})
		w := httptest.NewRecorder()
		api.browserProxyControl(w, httptest.NewRequest("POST", "/api/browser-proxy", strings.NewReader(string(body))))
		return w
	}
	pagePath := filepath.ToSlash(filepath.Join(site, "my #1.HTML"))
	if !strings.HasPrefix(pagePath, "/") {
		pagePath = "/" + pagePath
	}
	target := (&url.URL{Scheme: "file", Path: pagePath}).String()
	for _, bad := range []string{"file://remote/tmp/page.html", target + ".txt", target + ".missing.html"} {
		if w := create(bad); w.Code < 400 {
			t.Fatalf("accepted %s", bad)
		}
	}
	w := create(target)
	if w.Code != 201 {
		t.Fatal(w.Body.String())
	}
	var result map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	prefix := browserProxyPrefix + result["id"] + "/"
	if result["url"] != target || result["path"] != prefix+"my%20%231.HTML" {
		t.Fatal(result)
	}
	get := func(method, path string, status int) string {
		t.Helper()
		w := httptest.NewRecorder()
		api.browserProxyRequest(w, httptest.NewRequest(method, path, nil))
		if w.Code != status {
			t.Fatalf("%s %s got %d: %s", method, path, w.Code, w.Body.String())
		}
		if status == 200 && !strings.Contains(w.Header().Get("Content-Security-Policy"), "sandbox") {
			t.Fatal("missing sandbox")
		}
		return w.Body.String()
	}
	page := get("GET", result["path"], 200)
	if !strings.Contains(page, "tessera-browser-reload") || !strings.Contains(page, `href="assets/style.css">first`) {
		t.Fatal("missing bootstrap or content")
	}
	if got := get("GET", prefix+"assets/style.css", 200); got != "body{color:red}" {
		t.Fatal(got)
	}
	write("my #1.HTML", "second")
	if !strings.Contains(get("GET", result["path"], 200), "second") {
		t.Fatal("stale preview")
	}
	for _, bad := range []string{"../outside.js", "%2e%2e/outside.js", "link.js", ".hidden.js", "notes.txt", "assets/"} {
		get("GET", prefix+bad, 404)
	}
	get("POST", result["path"], 405)
	api.proxyManager().remove(result["id"])
	get("GET", result["path"], 404)
}
