package terminalaudio

import "bytes"

// StreamFilter removes v2 OSC from the PTY before both the native core and
// retained output. V1 and every unrelated byte pass through unchanged. Its
// partial stream requests are transient, so snapshots cannot carry audio.
type StreamFilter struct {
	prefix    int // matched bytes of StreamPrefix, including a possible lone ESC
	command   []byte
	escaped   bool // ESC inside a command, waiting for the second byte of ST
	oversized bool
}

type Part struct {
	Text  []byte
	Audio *Event
}

// nextStreamPrefix returns the length of ordinary text and the number of
// prefix bytes following it. Only a match at the end of a read can be partial.
func nextStreamPrefix(input []byte) (int, int) {
	// ANSI-heavy output has many escapes but usually no OSC introducer.
	if bytes.IndexByte(input, ']') < 0 {
		if len(input) > 0 && input[len(input)-1] == 0x1b {
			return len(input) - 1, 1
		}
		return len(input), 0
	}
	if i := bytes.Index(input, []byte(StreamPrefix)); i >= 0 {
		return i, len(StreamPrefix)
	}
	tail := input[max(0, len(input)-len(StreamPrefix)+1):]
	if i := bytes.LastIndexByte(tail, 0x1b); i >= 0 && bytes.HasPrefix([]byte(StreamPrefix), tail[i:]) {
		matched := len(tail) - i
		return len(input) - matched, matched
	}
	return len(input), 0
}

// Feed borrows input for the returned text. Consume it before reusing the PTY
// buffer. No input slice is retained by the filter between reads.
func (f *StreamFilter) Feed(input []byte) []Part {
	var parts []Part
	var text []byte
	emit := func() {
		if len(text) > 0 {
			parts = append(parts, Part{Text: text})
			text = nil
		}
	}
	for len(input) > 0 {
		if f.prefix == 0 {
			n, matched := nextStreamPrefix(input)
			if n > 0 {
				if text == nil {
					// Cap the slice so joining text around a discarded command
					// can never overwrite the caller's input.
					text = input[:n:n]
				} else {
					text = append(text, input[:n]...)
				}
			}
			f.prefix = matched
			input = input[n+matched:]
			continue
		}
		if f.prefix < len(StreamPrefix) {
			if input[0] == StreamPrefix[f.prefix] {
				f.prefix++
				input = input[1:]
			} else {
				// A held prefix was text. Retry the mismatching byte since
				// it may itself start a new command.
				text = append(text, StreamPrefix[:f.prefix]...)
				f.prefix = 0
			}
			continue
		}

		b := input[0]
		if f.escaped && b != '\\' {
			// A new escape cancels this command. Reconsider it as a prefix.
			*f = StreamFilter{prefix: 1}
			continue
		}
		input = input[1:]
		switch {
		case b == 7 || f.escaped:
			if !f.oversized {
				if e, ok := ParseStream(string(f.command)); ok {
					emit()
					parts = append(parts, Part{Audio: &e})
				}
			}
			*f = StreamFilter{}
		case b == 0x18 || b == 0x1a:
			*f = StreamFilter{}
			text = append(text, b)
		case b == 0x1b:
			f.escaped = true
		case len(f.command) < MaxStreamCommand:
			f.command = append(f.command, b)
		default:
			f.oversized = true
		}
	}
	emit()
	return parts
}
