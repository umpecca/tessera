package terminalcore

import (
	"testing"

	"tessera/internal/terminalaudio"
	"tessera/internal/terminalfile"
)

func TestHostWritePendingEffects(t *testing.T) {
	for _, tc := range []struct {
		name, sequence string
		want           PendingEffects
	}{
		{"ordinary", "\x1b[32mworking 界\x1b[0m", 0},
		{"reply", "\x1b[6n", PendingReplies},
		{"clipboard", "\x1b]52;c;aGk=\a", PendingClipboard},
		{"audio", terminalaudio.Prefix + "query;test\a", PendingAudio},
		{"files", terminalfile.Prefix + "upload;id;e30=\a", PendingFiles},
		{"bell", "\a", PendingAlerts},
		{"notification", "\x1b]777;notify;Build;Done\a", PendingAlerts},
		{"command", "\x1b]133;C\x1b\\", PendingCommands},
		{"progress", "\x1b]9;4;1;45\a", PendingProgress},
		{"synchronized", "\x1b[?2026h", PendingSynchronizedOutput},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, err := New(80, 24)
			if err != nil {
				t.Fatal(err)
			}
			defer c.Close()
			// A command can finish on a read containing only its last byte.
			for i := 0; i < len(tc.sequence); i++ {
				want := PendingEffects(0)
				// Ghostty dispatches OSC on ESC, before the final backslash of ST.
				if i == len(tc.sequence)-1 || tc.sequence[i:] == "\x1b\\" {
					want = tc.want
				}
				got, err := c.WriteHost([]byte(tc.sequence[i:i+1]), EffectCounters{})
				if err != nil || got != want {
					t.Fatalf("byte %d: got %x, want %x, err %v", i, got, want, err)
				}
			}
			// A later ordinary write must still see unconsumed effects.
			got, err := c.WriteHost([]byte("x"), EffectCounters{})
			if err != nil || got != tc.want {
				t.Fatalf("pending %x, want %x, err %v", got, tc.want, err)
			}
		})
	}
}

func TestHostWriteAcknowledgedEffects(t *testing.T) {
	c, err := New(80, 24)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	data := []byte("\a\x1b[6n\x1b]9;4;1;45\a\x1b[?2026h")
	want := PendingAlerts | PendingReplies | PendingProgress | PendingSynchronizedOutput
	if got, err := c.WriteHost(data, EffectCounters{}); err != nil || got != want {
		t.Fatalf("combined effects %x, want %x, err %v", got, want, err)
	}
	if reply, err := c.Replies(); err != nil || len(reply) == 0 {
		t.Fatalf("reply %q, err %v", reply, err)
	}
	seen := EffectCounters{Bells: 1, Progress: 1, SynchronizedStarts: 1}
	if got, err := c.WriteHost([]byte("ordinary"), seen); err != nil || got != 0 {
		t.Fatalf("stale effects %x, err %v", got, err)
	}
	if got, err := c.WriteHost(data, seen); err != nil || got != want {
		t.Fatalf("repeated effects %x, want %x, err %v", got, want, err)
	}
}
