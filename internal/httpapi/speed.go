package httpapi

import (
	"crypto/rand"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/gorilla/websocket"

	"tessera/internal/version"
)

const speedTransferLimit = 64 << 20

func speedPing(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]string{"version": version.Version})
}

func speedDownload(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, no-transform")
	n, err := strconv.Atoi(r.URL.Query().Get("bytes"))
	if err != nil || n < 1 || n > speedTransferLimit {
		writeError(w, http.StatusBadRequest, "Download size must be between 1 byte and 64 MiB")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(n))
	if r.Method != http.MethodHead {
		// Stream directly so a cancelled request stops generating data.
		_, _ = io.CopyN(w, rand.Reader, int64(n))
	}
}

func speedUpload(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.ContentLength > speedTransferLimit {
		writeError(w, http.StatusRequestEntityTooLarge, "Upload exceeds 64 MiB")
		return
	}
	start := time.Now()
	n, err := io.Copy(io.Discard, http.MaxBytesReader(w, r.Body, speedTransferLimit))
	elapsed := time.Since(start)
	if _, tooLarge := err.(*http.MaxBytesError); tooLarge {
		writeError(w, http.StatusRequestEntityTooLarge, "Upload exceeds 64 MiB")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "Incomplete upload")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"bytes": n, "receiveMs": float64(elapsed) / float64(time.Millisecond)})
}

func speedEcho(w http.ResponseWriter, r *http.Request) {
	upgrader := websocket.Upgrader{CheckOrigin: sameOriginWebSocket}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	defer closeOnSignInEnd(r.Context(), conn)()
	conn.SetReadLimit(256)
	deadline := time.Now().Add(time.Minute)
	conn.SetReadDeadline(deadline)
	conn.SetWriteDeadline(deadline)
	for {
		kind, data, err := conn.ReadMessage()
		if err != nil || conn.WriteMessage(kind, data) != nil {
			return
		}
	}
}
