package httpapi

import (
	"io"
	"io/fs"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

func (m *browserProxyManager) createFilePreview(w http.ResponseWriter, raw string) {
	target, err := url.Parse(raw)
	if err != nil || target.Host != "" || target.User != nil || !strings.HasPrefix(target.Path, "/") || strings.HasPrefix(target.Path, "//") || strings.Contains(target.Path, `\`) {
		writeError(w, http.StatusBadRequest, "Use a local file URL on the Tessera host.")
		return
	}
	// file:///C:/site/index.html has a leading slash before the drive.
	local := target.Path
	if runtime.GOOS == "windows" {
		local = strings.TrimPrefix(local, "/")
	}
	path := filepath.FromSlash(local)
	name := filepath.Base(path)
	ext := strings.ToLower(filepath.Ext(name))
	if !filepath.IsAbs(path) || filepath.Clean(path) != path || (ext != ".html" && ext != ".htm") || strings.HasPrefix(name, ".") {
		writeError(w, http.StatusBadRequest, "Choose an absolute path to an HTML file.")
		return
	}
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		writeError(w, http.StatusNotFound, "Cannot open the HTML file's directory on the Tessera host.")
		return
	}
	file := openPreviewFile(root, name)
	if file == nil {
		root.Close()
		writeError(w, http.StatusNotFound, "Cannot read that HTML file on the Tessera host.")
		return
	}
	file.Close()
	session, err := newBrowserProxySession(target)
	if err != nil {
		root.Close()
		writeError(w, http.StatusInternalServerError, "Cannot create file preview.")
		return
	}
	session.files = root
	m.add(session)
	writeJSON(w, http.StatusCreated, map[string]string{
		"id":   session.id,
		"url":  target.String(),
		"path": browserProxyPrefix + session.id + "/" + url.PathEscape(name) + querySuffix(target.RawQuery),
	})
}

// Keep the directory pinned across reloads. Root also confines symlink resolution.
func openPreviewFile(root *os.Root, name string) *os.File {
	info, err := root.Stat(name)
	if err != nil || !info.Mode().IsRegular() {
		return nil
	}
	f, err := root.Open(name)
	if err != nil {
		return nil
	}
	if info, err = f.Stat(); err != nil || !info.Mode().IsRegular() {
		f.Close()
		return nil
	}
	return f
}

func (s *browserProxySession) serveFilePreview(w http.ResponseWriter, r *http.Request, name string) {
	setBrowserProxyResponseHeaders(w.Header())
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		methodNotAllowed(w, "GET, HEAD")
		return
	}
	if !fs.ValidPath(name) || strings.Contains(name, `\`) || strings.HasPrefix(name, ".") || strings.Contains(name, "/.") {
		http.NotFound(w, r)
		return
	}
	ext := strings.ToLower(filepath.Ext(name))
	switch ext {
	case ".html", ".htm", ".css", ".js", ".mjs", ".json", ".wasm",
		".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".webp", ".avif",
		".woff", ".woff2", ".ttf", ".otf", ".mp3", ".wav", ".ogg", ".mp4", ".webm":
	default:
		http.NotFound(w, r)
		return
	}
	f := openPreviewFile(s.files, filepath.FromSlash(name))
	if f == nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", mime.TypeByExtension(ext))
	switch ext {
	case ".html", ".htm", ".css", ".js", ".mjs":
		response := &http.Response{Header: w.Header(), Body: f}
		if err := rewriteBrowserProxyResponse(response, browserProxyPrefix+s.id, s.target); err != nil {
			w.Header().Del("Content-Type")
			http.Error(w, "Cannot preview file (32 MiB rewrite limit).", http.StatusRequestEntityTooLarge)
			return
		}
		if r.Method == http.MethodGet {
			io.Copy(w, response.Body)
		}
	default:
		http.ServeContent(w, r, name, time.Time{}, f)
	}
}
