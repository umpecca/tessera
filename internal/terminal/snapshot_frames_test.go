package terminal

import (
	"bytes"
	"errors"
	"fmt"
	"testing"
)

func TestSnapshotFrames(t *testing.T) {
	const chunk = 64 * 1024
	for _, size := range []int{0, 17, chunk, 2 * chunk, 2*chunk + 37} {
		t.Run(fmt.Sprint(size), func(t *testing.T) {
			t.Parallel()
			data := make([]byte, size)
			for i := range data {
				data[i] = byte((i + size) % 251)
			}
			a := &Attachment{Sequence: 1<<34 + 17, Offset: 1<<35 + 12, Snapshot: bytes.Clone(data)}
			var first *byte
			sent := 0
			err := a.WriteSnapshotFrames(func() bool { return false }, func(frame []byte) error {
				if sent >= size {
					t.Fatal("unexpected extra frame")
				}
				end := min(sent+chunk, size)
				want := StateFrame(StateSnapshot, a.Sequence, a.Offset, data[sent:end])
				if !bytes.Equal(frame, want) {
					t.Fatalf("wrong frame at byte %d", sent)
				}
				if first == nil {
					first = &frame[0]
				} else if first != &frame[0] {
					t.Fatal("snapshot frame buffer was not reused")
				}
				sent = end
				return nil
			})
			if err != nil || sent != size || !bytes.Equal(a.Snapshot, data) {
				t.Fatalf("sent %d of %d bytes, error %v, or snapshot changed", sent, size, err)
			}
		})
	}
}

func TestSnapshotFramesStopOnPauseOrError(t *testing.T) {
	a := &Attachment{Snapshot: make([]byte, 3*64*1024)}
	failed := errors.New("write failed")
	for _, tc := range []struct {
		name   string
		paused bool
		want   int
		err    error
	}{
		{"already paused", true, 0, nil},
		{"paused after first chunk", false, 1, nil},
		{"failed first write", false, 1, failed},
	} {
		t.Run(tc.name, func(t *testing.T) {
			writes := 0
			paused := tc.paused
			err := a.WriteSnapshotFrames(func() bool { return paused }, func([]byte) error {
				writes++
				paused = tc.err == nil
				return tc.err
			})
			if err != tc.err || writes != tc.want {
				t.Fatalf("got %d writes and %v, want %d and %v", writes, err, tc.want, tc.err)
			}
		})
	}
}

func BenchmarkSnapshotFrames(b *testing.B) {
	a := &Attachment{Sequence: 42, Offset: 123, Snapshot: make([]byte, 5_904_361)}
	paused := func() bool { return false }
	var sent int64
	write := func(frame []byte) error {
		sent += int64(len(frame) - StateFrameHeader)
		return nil
	}
	b.SetBytes(int64(len(a.Snapshot)))
	b.ReportAllocs()
	for b.Loop() {
		if err := a.WriteSnapshotFrames(paused, write); err != nil {
			b.Fatal(err)
		}
	}
	if sent != int64(b.N)*int64(len(a.Snapshot)) {
		b.Fatalf("sent %d bytes", sent)
	}
}
