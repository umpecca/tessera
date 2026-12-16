# Task 335: Profile server CPU for background terminals

Status: complete (2026-12-16).

## Request

Investigate Tessera server CPU while multiple terminals generate output in sessions the user is not viewing.

## Scope

- Compare idle, visible, minimized and switched-away workloads. Identify the main server costs and recommend a measured next step.
- Approval: user directed the proposed server CPU investigation. No product behavior changes.

## Acceptance criteria

- [x] Measure server CPU independently of client and child process CPU.
- [x] Profile the background workload and distinguish required terminal processing from avoidable work.
- [x] Document limitations and a focused follow-up.

## Verification

Use temporary isolated local shell sessions, CPU profiling and relevant tests. Check output restoration after returning to a session.

## Implementation notes

Baseline includes Task 334. Preserve prior work.

### Results

Used the Task 334 binary with Chromium on loopback, an isolated home and database, two sessions of three real PTYs each and shell integration disabled. Sampled only the server PID via `ps -p <pid> -o time=`. A value of 100% means one CPU core. Each stage had two three-second samples after settling. Three synthetic producers rewrote 12 rows at 60 Hz each for 24 seconds. The other session remained idle.

| State | Server CPU samples |
| --- | --- |
| Six idle shells | 0%, 0% |
| Three busy and visible | 2.99%, 2.99% |
| Same three minimized | 2.33%, 1.99% |
| Switched to idle session | 2.00%, 2.33% |
| Returned after output ended | 0%, 0% |

Idle CPU was below the sampling resolution. All three restored terminals contained their own final numbered update. These are short macOS measurements on an Apple M5 Max. They exclude the browser and shell subprocesses. No battery, physical iPad or live Codex measurements.

### Where the CPU goes

- Held output at about 201 kB/s aggregate across three switched-away PTYs, varying producer writes per second per pane through 60, 240, 15 and 60. Four-second samples using the unmodified binary were 3.74%, 3.99%, 2.25% and 3.49%. The second workload deliberately used a higher byte rate than the visibility comparison. All final markers restored.
- Repeated with a temporary `go build -overlay=<probe> -o <server> ./cmd/tessera` counting reads and collecting a CPU profile. The three busy shells had no subscribers throughout the steady samples. At 240 writes/s per producer, observed about 720 PTY reads/s total, versus roughly 210–240 at 15 writes/s. A producer write can split across several reads. `go tool pprof -top -cum` attributed 290 of 470 sampled CPU milliseconds to the PTY read syscall over 21 seconds. This is a small sample with 100 ms in unresolved external code. Use it for direction, not a precise cost breakdown.
- `go test -overlay=<probe> ./internal/terminal -run '^$' -bench '^BenchmarkCPU335$' -benchmem -benchtime=200ms -count=3` passed. Median time per four 291-byte updates in an 80×24 terminal was 20.63 µs detached, 20.52 µs with a paused subscriber, 19.32 µs for WriteHost alone, and 0.14 µs for replay framing alone. Combining all four after reading took 19.51 µs. These isolated timings exclude I/O and are not additive.
- `go test ./internal/terminal ./internal/terminalcore ./internal/httpapi` passed (first two cached). No production code or generated assets changed.

### Recommendation

Keep the current background processing policy. The server skips queueing for paused subscribers and has no browser delivery for detached sessions. It must still drain PTYs, maintain scrollback and state, answer terminal queries and deliver effects. Batching after reads saves little in this workload and cannot remove the read syscalls. Delaying reads could stall programs and replies. Next, benchmark large build bursts with a slow client, tracking PTY reads, queue depth, active typing delay and replay or snapshot recovery before deciding on any change.
