package terminal

import (
	"bytes"
	"runtime"
	"testing"
)

// Measure live heap separately from cumulative allocations. Rewriting a
// single line fills replay history without growing the core's screen history.
// Run with -benchtime=1x -count=3 for a cold fill of four warmed terminals.
func BenchmarkTerminalHistory(b *testing.B) {
	const terminals = 4
	const perTerminal = 4 << 20
	payload := bytes.Repeat([]byte("\rbuild123456789\r"), 512)
	var sessions [terminals]*ManagedSession
	for i := range sessions {
		sessions[i], _ = stateSession(b)
		sessions[i].publish(payload)
	}
	var before, after runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&before)
	b.SetBytes(terminals * perTerminal)
	b.ReportAllocs()
	b.ResetTimer()
	for range b.N {
		for range perTerminal / len(payload) {
			for _, s := range sessions {
				s.publish(payload)
			}
		}
	}
	b.StopTimer()
	runtime.GC()
	runtime.ReadMemStats(&after)
	runtime.KeepAlive(sessions)
	b.ReportMetric(float64(int64(after.HeapAlloc)-int64(before.HeapAlloc))/terminals, "live-B/terminal")
}

// Include all host-side polls, replay retention and publishing costs.
func BenchmarkSessionOutput(b *testing.B) {
	for _, tc := range []struct {
		name string
		data []byte
	}{
		{"echo", []byte("x")},
		{"redraw", []byte("\r\x1b[2K\x1b[32mBuilding package 123/456\x1b[0m")},
		{"plain", bytes.Repeat([]byte("\rbuild123456789\r"), 512)},
		{"progress", []byte("\x1b]9;4;1;45\a")},
	} {
		b.Run(tc.name, func(b *testing.B) {
			s, _ := stateSession(b)
			s.publish(tc.data)
			b.SetBytes(int64(len(tc.data)))
			b.ReportAllocs()
			for b.Loop() {
				s.publish(tc.data)
			}
		})
	}
}
