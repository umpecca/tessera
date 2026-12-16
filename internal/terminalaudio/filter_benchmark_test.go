package terminalaudio

import (
	"strings"
	"testing"
)

func BenchmarkStreamFilter(b *testing.B) {
	packet := StreamSequence(Event{Action: "stream-data", ID: "music", Token: "first", Data: "AgD8AA=="})
	for _, workload := range []struct {
		name, input string
	}{
		{"echo", "x"},
		{"plain", strings.Repeat("\rbuild123456789\r", 512)},
		{"ansi", strings.Repeat("\x1b[2K\x1b[32mWorking\x1b[0m\r\x1b[1A", 300)},
		{"unicode", strings.Repeat("ÅÉgyp 界 é देवनागरी 🚀\r\n", 180)},
		{"sixel", "\x1bPq" + strings.Repeat("!8~", 2700) + "\x1b\\"},
		{"kitty", "\x1b_Ga=T,f=24;" + strings.Repeat("AQID", 2000) + "\x1b\\"},
		{"title", "\x1b]0;build\x07" + strings.Repeat("output\r\n", 1000)},
		{"mixed", strings.Repeat("before\r\n", 500) + string(packet) + strings.Repeat("after\r\n", 500)},
	} {
		b.Run(workload.name, func(b *testing.B) {
			var f StreamFilter
			data := []byte(workload.input)
			b.SetBytes(int64(len(data)))
			b.ReportAllocs()
			for b.Loop() {
				parts := f.Feed(data)
				if len(parts) == 0 {
					b.Fatal("missing output")
				}
			}
		})
	}
}
