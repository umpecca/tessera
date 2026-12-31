package web

import (
	"encoding/json"
	"image/png"
	"io/fs"
	"path"
	"regexp"
	"strings"
	"testing"
)

func TestTopLevelBrowserAssetsAreEmbedded(t *testing.T) {
	if _, err := fs.Stat(Files, "startup.js"); err != nil {
		t.Errorf("early startup script is not embedded: %v", err)
	}
	for _, name := range []string{"manifest.webmanifest", "assets/sign-in-focus.mjs", "speed-test.mjs", "browser-pane.mjs", "oled-border-size.mjs", "pane-activation.mjs", "terminal-input.mjs", "terminal-keyboard.mjs", "terminal-settings.mjs", "workspace-concurrency.mjs", "clipboard-bridge.mjs", "compatibility.mjs", "extensions/firefox-clipboard.json", "extensions/tessera-clipboard-dev.zip", "extensions/firefox-clipboard-help.html", "extensions/clipboard-help.css", "assets/DotMatrixMono-Regular.woff2", "assets/DotMatrixMono-Bold.woff2", "assets/DotMatrix-OFL.txt", "assets/WebPlus_IBM_VGA_8x16.woff", "assets/IBMVGA8x16-LICENSE.txt", "assets/NotoSansSymbols2-Regular.ttf", "assets/NotoSansSymbols2-OFL.txt"} {
		if _, err := fs.Stat(Files, name); err != nil {
			t.Errorf("embedded asset %q: %v", name, err)
		}
	}
}

func TestAppModuleImportsAreEmbedded(t *testing.T) {
	// Follow controller imports and lazy vendor modules, not just the entry point.
	importPattern := regexp.MustCompile(`(?:from\s+|import\(\s*)["'](\./[^"']+)["']`)
	pending := []string{"app.js"}
	seen := map[string]bool{}
	for len(pending) > 0 {
		name := pending[0]
		pending = pending[1:]
		if seen[name] {
			continue
		}
		seen[name] = true
		module, err := fs.ReadFile(Files, name)
		if err != nil {
			t.Errorf("module %q is not embedded: %v", name, err)
			continue
		}
		for _, match := range importPattern.FindAllSubmatch(module, -1) {
			imported, _, _ := strings.Cut(string(match[1]), "?")
			pending = append(pending, path.Join(path.Dir(name), imported))
		}
	}
}

func TestAdditionalApplicationFontsAreEmbedded(t *testing.T) {
	for _, font := range []struct {
		stem, extension, license string
	}{
		{"Hack", ".woff2", "Hack-LICENSE.txt"},
		{"CascadiaCode", ".woff2", "CascadiaCode-OFL.txt"},
		{"Iosevka", ".woff2", "Iosevka-OFL.txt"},
		{"VictorMono", ".woff2", "VictorMono-OFL.txt"},
		{"Inconsolata", ".ttf", "Inconsolata-OFL.txt"},
	} {
		for _, name := range []string{font.stem + "-Regular" + font.extension, font.stem + "-Bold" + font.extension, font.license} {
			if info, err := fs.Stat(Files, "assets/"+name); err != nil || info.Size() == 0 {
				t.Errorf("missing or empty embedded font asset %s: %v", name, err)
			}
		}
	}
}

func TestWebAppIconAssets(t *testing.T) {
	expectedSizes := map[string]int{
		"assets/tessera-app-icon-180.png":          180,
		"assets/tessera-app-icon-192.png":          192,
		"assets/tessera-app-icon-512.png":          512,
		"assets/tessera-app-icon-maskable-512.png": 512,
	}
	for name, expectedSize := range expectedSizes {
		file, err := Files.Open(name)
		if err != nil {
			t.Errorf("open embedded icon %q: %v", name, err)
			continue
		}
		config, err := png.DecodeConfig(file)
		file.Close()
		if err != nil {
			t.Errorf("decode embedded icon %q: %v", name, err)
			continue
		}
		if config.Width != expectedSize || config.Height != expectedSize {
			t.Errorf("icon %q dimensions = %dx%d, want %dx%d", name, config.Width, config.Height, expectedSize, expectedSize)
		}
	}

	index, err := fs.ReadFile(Files, "index.html")
	if err != nil {
		t.Fatalf("read embedded index: %v", err)
	}
	for _, name := range []string{`rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=3"`, "tessera-app-icon-192.png"} {
		if !strings.Contains(string(index), name) {
			t.Errorf("index.html does not reference %q", name)
		}
	}

	manifestBytes, err := fs.ReadFile(Files, "manifest.webmanifest")
	if err != nil {
		t.Fatalf("read embedded manifest: %v", err)
	}
	var manifest struct {
		Icons []struct {
			Source  string `json:"src"`
			Purpose string `json:"purpose"`
		} `json:"icons"`
	}
	if err := json.Unmarshal(manifestBytes, &manifest); err != nil {
		t.Fatalf("decode manifest: %v", err)
	}
	wantedIcons := map[string]string{
		"/assets/tessera-app-icon-192.png?v=2":          "any",
		"/assets/tessera-app-icon-512.png?v=2":          "any",
		"/assets/tessera-app-icon-maskable-512.png?v=2": "maskable",
	}
	for _, icon := range manifest.Icons {
		if purpose, ok := wantedIcons[icon.Source]; ok && icon.Purpose == purpose {
			delete(wantedIcons, icon.Source)
		}
	}
	for name := range wantedIcons {
		t.Errorf("manifest is missing icon %q", name)
	}
}
