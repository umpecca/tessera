package terminal

import (
	"strings"
	"testing"
)

func BenchmarkMouseModeTracker(b *testing.B) {
	for _, tc := range []struct{ name, data string }{
		{"echo", "x"},
		{"plain", strings.Repeat("\rbuild123456789\r", 512)},
		{"ansi", strings.Repeat("\x1b[2K\x1b[32mWorking\x1b[0m\r\x1b[1A", 300)},
		{"mixed", "\x1b[?1002;1006h" + strings.Repeat("\x1b[32mchecking 界\x1b[0m "+strings.Repeat("output ", 12)+"\r\n", 75) + "\x1b[?1002;1006l"},
		{"modes", strings.Repeat("\x1b[?1003;1016h\x1b[?1003;1016l", 300)},
	} {
		b.Run(tc.name, func(b *testing.B) {
			var tracker mouseModeTracker
			data := []byte(tc.data)
			b.SetBytes(int64(len(data)))
			b.ReportAllocs()
			for b.Loop() {
				tracker.consume(data)
			}
		})
	}
}

func TestMouseModeTrackerBulkReads(t *testing.T) {
	ansi := strings.Repeat("\x1b[32mworking 界\x1b[0m\r", 64)
	for _, tc := range []struct {
		name, first, second string
		state               int
	}{
		{"plain", strings.Repeat("check?", 64), "\x1b[?1002;1006h", mouseParserGround},
		{"colors", ansi, "\x1b[?1002;1006h", mouseParserGround},
		{"escape", ansi + "\x1b\x1b", "[?1002;1006h", mouseParserEscape},
		{"CSI", ansi + "\x1b[", "?1002;1006h", mouseParserCSI},
		{"parameters", ansi + "\x1b[?1002;", "1006h", mouseParserPrivate},
		{"oversized", ansi + "\x1b[?" + strings.Repeat("0", 65) + "9h", "\x1b[?1002;1006h", mouseParserGround},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var tracker mouseModeTracker
			tracker.consume([]byte(tc.first))
			if tracker.state != tc.state || tracker.enabled() {
				t.Fatalf("unexpected state after first read: %+v", tracker)
			}
			tracker.consume([]byte(tc.second + ansi))
			if !tracker.modes[1002] || !tracker.modes[1006] || tracker.state != mouseParserGround {
				t.Fatalf("lost mouse modes: %+v", tracker)
			}
			tracker.consume([]byte(ansi + "\x1bc" + ansi))
			if len(tracker.modes) != 0 {
				t.Fatalf("missed reset: %+v", tracker)
			}
		})
	}
}
