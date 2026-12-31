package terminal

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"tessera/internal/terminalaudio"
	"tessera/internal/terminalcore"
	"tessera/internal/terminalfile"
)

const defaultReplayLimit = 4 * 1024 * 1024

// Cursor identifies the shell and core, the last applied state sequence
// and the corresponding byte offset in filtered PTY output.
type Cursor struct {
	Epoch    string
	Offset   int64
	Sequence uint64
	Core     string
	// Hidden attachments deliver lifecycle notices only. CatchUpReplay bounds
	// the missing suffix on reveal/retry; older clients keep snapshot-on-change.
	OutputPaused      bool
	SnapshotIfChanged bool
	CatchUpReplay     bool
	// Watch attaches without giving the shell this client's size, even when
	// no other client is showing it, as a phone looking in does.
	Watch bool
}

// Attachment is one client's view of a session at the moment it attaches.
// Sequence and Offset mark the snapshot cutoff on reset, or the client's
// applied position before replay. Headers and control events do not advance
// the PTY byte offset.
type Attachment struct {
	DeclineFile                       func(string, string)
	FileWake                          <-chan struct{}
	ReadFile                          func() (terminalfile.Event, bool)
	EnableFiles                       func(string)
	HandoffFiles                      func()
	CancelFiles                       func()
	Epoch                             string
	Offset                            int64
	Reset                             bool
	Replay                            []byte
	Events                            <-chan []byte
	Unsubscribe                       func()
	PauseOutput                       func()
	AudioWake                         <-chan struct{}
	ReadAudio                         func() (terminalaudio.Event, bool)
	EnableAudio                       func(bool)
	AlertWake                         <-chan struct{}
	ReadAlert                         func() (Alert, bool)
	ReadProgress                      func() (Progress, bool)
	SetFocus                          func(bool)
	Protocol                          int
	Sequence                          uint64
	Core                              string
	Snapshot                          []byte
	RetainedOutputBytes               int
	Cols, Rows, CellWidth, CellHeight int
	Err                               error
}

// newEpoch identifies one session's byte stream. It has to differ between a
// shell and its replacement in the same pane, and across a server restart,
// or a client could resume into a stream that only looks like the one it
// was watching.
func newEpoch() string {
	var raw [8]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	return hex.EncodeToString(raw[:])
}

type Manager struct {
	// Set before the first attachment. Alert delivery must never block the PTY.
	Push     chan<- PushEvent
	Files    *terminalfile.Broker
	mu       sync.Mutex
	sessions map[string]*ManagedSession
}

// subscriber holds bytes on their way to one attached client. The PTY read
// loop can afford neither to wait on a browser nor to skip what it hands
// over: waiting lets one slow client stall the shell for everyone, and
// skipping leaves a hole no client can detect. So output queues per client,
// and a client that falls further behind than the replay log retains is
// disconnected — a dropped connection is something the browser notices and
// resumes from, which lost bytes are not.
// Hidden clients explicitly pause their delivery and restore changed state
// from a snapshot when revealed; their lifecycle channel remains connected.
type subscriber struct {
	fileWake        chan struct{}
	filePending     []terminalfile.Event
	fileBytes       int
	fileClient      string
	fileGeneration  string
	fileHandoff     bool
	events          chan []byte
	wake            chan struct{}
	quit            chan struct{}
	pause           chan struct{}
	pending         [][]byte
	bytes           int
	limit           int
	overrun         bool
	done            bool
	paused          bool
	audioEnabled    bool
	audioWake       chan struct{}
	audioPending    []terminalaudio.Event
	audioBytes      int
	alertWake       chan struct{}
	alertPending    []Alert
	progressPending *Progress
	focused         bool
}

type ManagedSession struct {
	fileReplies   chan string
	fileReplyOnce sync.Once
	manager       *Manager
	workspaceID   string
	paneID        string
	session       *Session
	subscribers   map[*subscriber]struct{}
	replayLimit   int
	// epoch names this session's byte stream and published counts how much
	// of it has been produced. Together they let a returning client be told
	// exactly what it missed, instead of the whole scrollback every time.
	epoch     string
	published int64
	closed    atomic.Bool
	// terminated marks a session the host ended: a closed pane, a dropped
	// workspace, or a server going down. exited marks the other way out,
	// where the shell itself finished. Attaching clients need to tell them
	// apart, since only the first is worth reconnecting through.
	terminated                        atomic.Bool
	exited                            atomic.Bool
	exitErr                           error
	closeOnce                         sync.Once
	mu                                sync.Mutex
	mouseModes                        mouseModeTracker
	core                              *terminalcore.Core
	cols, rows, cellWidth, cellHeight int
	light                             bool
	sequence                          uint64
	stateEvents                       []stateEvent
	stateBytes                        int
	started                           time.Time
	outputTimings                     [outputTimingSlots]OutputTiming
	streamFilter                      terminalaudio.StreamFilter
	audioStreams                      map[string]liveAudioStream
	audioStreamOrder                  uint64
	bellCount                         uint32
	alertSequence                     uint64
	unseenAlert                       *Alert
	alertLimiter                      alertLimiter
	focused                           bool
	progress                          Progress
	progressRevision                  uint32
	synchronizedOutputStarts          uint32
	command                           *runningCommand
	lastCommand                       *CommandResult
	recentCommands                    []string
	// sizeGeneration counts changes of size; claim is a size a browser
	// took for a while (size.go).
	sizeGeneration          uint64
	claim                   *sizeClaim
	marksPrompts            bool
	lastOutput              time.Time
	synchronizedOutputTimer *time.Timer
}

const outputTimingSlots = 512

// OutputTiming locates one output event on the host's monotonic clock, in
// microseconds since the session started.
type OutputTiming struct {
	Sequence uint64
	ReadUs   int64
	QueuedUs int64
}

func NewManager() *Manager {
	return &Manager{
		sessions: map[string]*ManagedSession{},
		Files:    terminalfile.NewBroker(),
	}
}

func (m *Manager) Attach(workspaceID, paneID, cwd string, launch Launch, cols, rows int, cursor Cursor) (*ManagedSession, *Attachment, error) {
	if m == nil {
		return nil, nil, errors.New("terminal manager is not available")
	}
	if paneID == "" {
		return nil, nil, errors.New("paneId is required")
	}
	if workspaceID == "" {
		workspaceID = "default"
	}
	key := sessionKey(workspaceID, paneID)

	m.mu.Lock()
	existing := m.sessions[key]
	if existing != nil && existing.isClosed() {
		delete(m.sessions, key)
		existing = nil
	}
	m.mu.Unlock()
	if existing != nil && !existing.isClosed() {
		return existing, existing.join(cursor, cols, rows), nil
	}

	core, err := terminalcore.New(cols, rows)
	if err != nil {
		return nil, nil, err
	}
	session, err := Start(cwd, launch, cols, rows)
	if err != nil {
		core.Close()
		return nil, nil, err
	}
	if launch.TERM == "" {
		launch.TERM = defaultTerminalTERM
	}
	_ = core.SetTermName(launch.TERM)
	managed := &ManagedSession{
		manager:     m,
		workspaceID: workspaceID,
		paneID:      paneID,
		session:     session,
		subscribers: map[*subscriber]struct{}{},
		epoch:       newEpoch(),
		core:        core,
		cols:        cols, rows: rows, cellWidth: 8, cellHeight: 16,
		started: time.Now(),
	}

	m.mu.Lock()
	existing = m.sessions[key]
	if existing != nil && existing.isClosed() {
		delete(m.sessions, key)
		existing = nil
	}
	if existing != nil {
		m.mu.Unlock()
		_ = session.Close()
		core.Close()
		return existing, existing.join(cursor, cols, rows), nil
	}
	m.sessions[key] = managed
	m.mu.Unlock()

	attachment := managed.subscribe(cursor)
	go managed.readLoop()
	go managed.watchProcess()
	return managed, attachment, nil
}

func (m *Manager) Terminate(workspaceID, paneID string) {
	if m == nil || paneID == "" {
		return
	}
	if workspaceID == "" {
		workspaceID = "default"
	}
	m.mu.Lock()
	session := m.sessions[sessionKey(workspaceID, paneID)]
	m.mu.Unlock()
	if session != nil {
		session.Close()
	}
}

func (m *Manager) TerminateWorkspace(workspaceID string) {
	if m == nil {
		return
	}
	if workspaceID == "" {
		workspaceID = "default"
	}
	m.mu.Lock()
	sessions := make([]*ManagedSession, 0)
	for _, session := range m.sessions {
		if session.workspaceID == workspaceID {
			sessions = append(sessions, session)
		}
	}
	m.mu.Unlock()
	for _, session := range sessions {
		// Closing the session cancels its transfers; the shared file broker
		// must stay available to other workspaces until the manager closes.
		session.Close()
	}
}

func (m *Manager) Close() {
	if m == nil {
		return
	}
	m.mu.Lock()
	sessions := make([]*ManagedSession, 0, len(m.sessions))
	for _, session := range m.sessions {
		sessions = append(sessions, session)
	}
	m.mu.Unlock()
	for _, session := range sessions {
		session.Close()
	}
	if m.Files != nil {
		m.Files.Close()
	}
}

func (m *Manager) remove(workspaceID, paneID string, session *ManagedSession) {
	m.mu.Lock()
	key := sessionKey(workspaceID, paneID)
	if m.sessions[key] == session {
		delete(m.sessions, key)
	}
	m.mu.Unlock()
}

func (s *ManagedSession) Write(p []byte) (int, error) {
	if s == nil {
		return 0, io.ErrClosedPipe
	}
	// s.session is fixed when the session is created, so input reads it
	// without s.mu. Taking the lock here made keystrokes such as Ctrl+C wait
	// for the parser to finish whatever output chunk it was holding it for.
	if s.isClosed() || s.session == nil {
		return 0, io.ErrClosedPipe
	}
	return s.session.Write(p)
}

// WriteMouse forwards a browser-generated mouse report only while the PTY's
// latest output says a DEC mouse tracking mode asking for it is enabled: any
// mode for presses, 1000, 1002 or 1003 for releases and the wheel, 1002 or
// 1003 for drags, and 1003 for movement with no button. Browser mouse input
// is tagged separately so ordinary keyboard input and pasted escape sequences
// are never filtered by this race guard. The browser sends SGR; a program
// that asked for another report format gets that format.
func (s *ManagedSession) WriteMouse(p []byte) (int, error) {
	if s == nil {
		return 0, io.ErrClosedPipe
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.isClosed() || s.session == nil {
		return 0, io.ErrClosedPipe
	}
	if !s.mouseModes.allows(p) {
		return len(p), nil
	}
	report := s.mouseModes.encode(p)
	if report == nil {
		return len(p), nil
	}
	if _, err := s.session.Write(report); err != nil {
		return 0, err
	}
	return len(p), nil
}

// join subscribes another browser to a running session. The shell has one
// size however many browsers show it, and it stays with whoever is using the
// terminal: a browser that attaches while another is already showing it, such
// as a background tab reconnecting after sleep, does not take the size. The
// browser in use claims it by sending its own grid. A watching client never
// takes it on attaching.
func (s *ManagedSession) join(cursor Cursor, cols, rows int) *Attachment {
	s.mu.Lock()
	shared := len(s.subscribers) > 0
	s.mu.Unlock()
	attachment := s.subscribe(cursor)
	if !shared && !cursor.Watch {
		_ = s.Resize(cols, rows)
	}
	return attachment
}

func (s *ManagedSession) Resize(cols, rows int) error {
	if s == nil {
		return io.ErrClosedPipe
	}
	s.mu.Lock()
	w, h := s.cellWidth, s.cellHeight
	s.mu.Unlock()
	if w == 0 {
		w = 8
	}
	if h == 0 {
		h = 16
	}
	return s.ResizeWithMetrics(cols, rows, w, h)
}

func (s *ManagedSession) Close() {
	if s == nil {
		return
	}
	s.closeOnce.Do(func() {
		// Claim the session before the PTY goes away, so the read loop it
		// wakes up does not mistake this for the shell exiting on its own.
		s.terminated.Store(true)
		s.mu.Lock()
		session := s.session
		if s.synchronizedOutputTimer != nil {
			s.synchronizedOutputTimer.Stop()
		}
		s.mu.Unlock()
		if session != nil {
			_ = session.Close()
		}
		s.finish()
	})
}

// watchProcess ends the session when the shell process does. A PTY that
// stays readable after its process is gone would otherwise leave the read
// loop parked forever, holding open a pane whose shell is already dead:
// Windows ConPTY does exactly that, so waiting on the process is the only
// reliable notice either platform gives.
func (s *ManagedSession) watchProcess() {
	s.mu.Lock()
	session := s.session
	s.mu.Unlock()
	if session == nil {
		return
	}
	err := <-session.Done()
	s.markExited(err)
	// Closing the PTY releases the read loop, which is still parked on a
	// handle that will never produce another byte.
	_ = session.Close()
	s.finish()
}

// markExited records that the shell ended on its own. The read loop and the
// process watcher race to notice, and each way of finding out carries its
// own error, so the first one to arrive is the one that gets to explain it.
func (s *ManagedSession) markExited(err error) {
	if s.terminated.Load() {
		return
	}
	s.mu.Lock()
	if !s.exited.Load() {
		s.exitErr = err
		s.exited.Store(true)
	}
	s.mu.Unlock()
}

// Exited reports whether the shell finished on its own, along with the error
// that ended it when there was one. A session the host terminated is not an
// exit: the pane went away, the shell did not.
func (s *ManagedSession) Exited() (bool, error) {
	if s == nil || !s.exited.Load() {
		return false, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return true, s.exitErr
}

func (s *ManagedSession) readLoop() {
	buf := make([]byte, 8192)
	for {
		n, err := s.session.Read(buf)
		if n > 0 {
			// publishRead consumes the input synchronously. StateFrame owns
			// the bytes retained for replay and queued for subscribers.
			s.publishRead(buf[:n], time.Now())
		}
		if err != nil {
			// The end of the shell reaches the browser as a close frame
			// rather than a line of output, which would land in scrollback
			// and read like something the shell itself printed.
			if errors.Is(err, io.EOF) {
				// EOF only says the PTY ended. The process watcher owns the
				// exit result, so EOF must not win a race with a failed exit.
				if s.session.Done() != nil {
					return
				}
				err = nil
			}
			s.markExited(err)
			s.finish()
			return
		}
	}
}

func (s *ManagedSession) subscribe(cursor Cursor) *Attachment {
	sub := &subscriber{
		events:         make(chan []byte),
		wake:           make(chan struct{}, 1),
		quit:           make(chan struct{}),
		pause:          make(chan struct{}),
		limit:          s.retentionLimit(),
		paused:         cursor.OutputPaused,
		audioWake:      make(chan struct{}, 1),
		alertWake:      make(chan struct{}, 1),
		fileWake:       make(chan struct{}, 1),
		fileGeneration: newEpoch(),
	}
	if sub.paused {
		close(sub.pause)
	}
	s.mu.Lock()
	// The replay and the live subscription are decided under one lock, so
	// nothing the shell prints can fall between them.
	attachment := &Attachment{
		DeclineFile: func(id, epoch string) {
			s.mu.Lock()
			client := sub.fileClient
			s.mu.Unlock()
			if epoch == s.epoch && client != "" && s.manager != nil && s.manager.Files != nil {
				s.manager.Files.Decline(s.workspaceID, s.paneID, s.epoch, id, client)
			}
		},
		Epoch:        s.epoch,
		Events:       sub.events,
		Unsubscribe:  func() {},
		PauseOutput:  func() {},
		AudioWake:    sub.audioWake,
		AlertWake:    sub.alertWake,
		ReadAlert:    func() (Alert, bool) { return s.readAlert(sub) },
		ReadProgress: func() (Progress, bool) { return s.readProgress(sub) },
		SetFocus: func(focused bool) {
			if replies := s.setFocus(sub, focused); len(replies) > 0 {
				_, _ = s.Write(replies)
			}
		},
		FileWake:     sub.fileWake,
		ReadFile:     func() (terminalfile.Event, bool) { return s.readFile(sub) },
		EnableFiles:  func(client string) { s.enableFiles(sub, client) },
		HandoffFiles: func() { s.mu.Lock(); sub.fileHandoff = true; s.mu.Unlock() },
		CancelFiles:  func() { s.detachFiles(sub, false) },
		ReadAudio: func() (terminalaudio.Event, bool) {
			s.mu.Lock()
			defer s.mu.Unlock()
			if len(sub.audioPending) == 0 {
				return terminalaudio.Event{}, false
			}
			event := sub.audioPending[0]
			sub.audioPending[0] = terminalaudio.Event{}
			sub.audioPending = sub.audioPending[1:]
			sub.audioBytes -= audioEventBytes(event)
			if len(sub.audioPending) > 0 {
				select {
				case sub.audioWake <- struct{}{}:
				default:
				}
			}
			return event, true
		},
		EnableAudio: func(enabled bool) {
			s.mu.Lock()
			defer s.mu.Unlock()
			sub.audioEnabled = enabled
			clear(sub.audioPending)
			sub.audioPending = nil
			sub.audioBytes = 0
			if enabled {
				s.joinAudioStreamsLocked(sub)
			}
		},
	}
	s.stateAttachLocked(cursor, attachment)
	if s.isClosed() {
		close(sub.events)
		s.mu.Unlock()
		return attachment
	}
	s.subscribers[sub] = struct{}{}
	s.mu.Unlock()
	go s.pump(sub)

	var once sync.Once
	attachment.Unsubscribe = func() {
		once.Do(func() {
			s.mu.Lock()
			wasFocused := sub.focused
			s.releaseLocked(sub)
			s.mu.Unlock()
			// The pump may be parked on a send nobody is reading any more.
			close(sub.quit)
			if wasFocused {
				s.focusLeft()
			}
		})
	}
	// Pausing is permanent for this attachment; visibility resumes through a
	// new atomic snapshot/live subscription. The pump still closes on exit.
	attachment.PauseOutput = func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if sub.paused {
			return
		}
		sub.paused = true
		clear(sub.pending)
		sub.pending = nil
		sub.bytes = 0
		close(sub.pause)
	}
	return attachment
}

// pump carries queued output to one client. It runs outside the session lock
// so a browser that stops reading blocks only its own delivery.
func (s *ManagedSession) pump(sub *subscriber) {
	defer close(sub.events)
	for {
		select {
		case <-sub.wake:
		case <-sub.quit:
			return
		}
		for {
			s.mu.Lock()
			if len(sub.pending) == 0 {
				finished := sub.done
				s.mu.Unlock()
				if finished {
					return
				}
				break
			}
			chunk := sub.pending[0]
			// Clearing the slot lets the chunk be collected once it is sent;
			// resliced-past elements stay reachable through the array.
			sub.pending[0] = nil
			sub.pending = sub.pending[1:]
			sub.bytes -= len(chunk)
			s.mu.Unlock()

			select {
			case sub.events <- chunk:
			case <-sub.pause:
				// Release a chunk already taken from the queue when hiding.
			case <-sub.quit:
				return
			}
		}
	}
}

func (s *ManagedSession) publish(chunk []byte) {
	s.publishRead(chunk, time.Now())
}

func (s *ManagedSession) publishRead(chunk []byte, readAt time.Time) {
	if len(chunk) == 0 {
		return
	}
	s.mu.Lock()
	var replies []byte
	var clipboard [][]byte
	var audioEvents []terminalaudio.Event
	var fileCommands []terminalfile.Command
	var notifications []terminalcore.Notification
	var rang bool
	var commandAlerts []Alert
	var progress Progress
	var progressChanged, checkSync bool
	var clean []byte
	fail := func(err error) {
		s.mu.Unlock()
		s.markExited(err)
		s.Close()
	}
	for _, part := range s.streamFilter.Feed(chunk) {
		if part.Audio != nil {
			audioEvents = append(audioEvents, *part.Audio)
			continue
		}
		// Reuse the filter's text unless audio split this read into parts.
		if clean == nil {
			clean = part.Text
		} else {
			clean = append(clean, part.Text...)
		}
		if s.core == nil {
			continue
		}
		pending, err := s.core.WriteHost(part.Text, terminalcore.EffectCounters{
			Bells:              s.bellCount,
			Progress:           s.progressRevision,
			SynchronizedStarts: s.synchronizedOutputStarts,
		})
		if err != nil {
			fail(err)
			return
		}
		if pending&terminalcore.PendingReplies != 0 {
			coreReplies, err := s.core.Replies()
			if err != nil {
				fail(err)
				return
			}
			replies = append(replies, coreReplies...)
		}
		if pending&terminalcore.PendingClipboard != 0 {
			writes, err := s.core.Clipboard()
			if err != nil {
				fail(err)
				return
			}
			clipboard = append(clipboard, writes...)
		}
		if pending&terminalcore.PendingAudio != 0 {
			events, audioReplies, err := s.core.Audio()
			if err != nil {
				fail(err)
				return
			}
			audioEvents = append(audioEvents, events...)
			replies = append(replies, audioReplies...)
		}
		if pending&terminalcore.PendingFiles != 0 {
			commands, err := s.core.Files()
			if err != nil {
				fail(err)
				return
			}
			fileCommands = append(fileCommands, commands...)
		}
		if pending&terminalcore.PendingAlerts != 0 {
			coreNotifications, coreRang, err := s.readAlertsLocked()
			if err != nil {
				fail(err)
				return
			}
			notifications = append(notifications, coreNotifications...)
			rang = rang || coreRang
		}
		if pending&terminalcore.PendingCommands != 0 {
			finished, err := s.readCommandsLocked(readAt)
			if err != nil {
				fail(err)
				return
			}
			commandAlerts = append(commandAlerts, finished...)
		}
		if pending&terminalcore.PendingProgress != 0 {
			coreProgress, changed, err := s.readProgressLocked()
			if err != nil {
				fail(err)
				return
			}
			if changed {
				progress, progressChanged = coreProgress, true
			}
		}
		// Restart the watchdog only once, even if audio split this read.
		if pending&terminalcore.PendingSynchronizedOutput != 0 {
			checkSync = true
		}
	}
	chunk = clean
	if len(chunk) > 0 {
		s.mouseModes.consume(chunk)
		// published counts the stream, not what is still retained: trimming the
		// front of the replay log must not move a client's position.
		s.published += int64(len(chunk))
		s.lastOutput = readAt
		if s.core != nil {
			s.publishStateLocked(StateOutput, chunk)
			s.outputTimings[s.sequence%outputTimingSlots] = OutputTiming{
				Sequence: s.sequence,
				ReadUs:   readAt.Sub(s.started).Microseconds(),
				QueuedUs: time.Since(s.started).Microseconds(),
			}
			for _, text := range clipboard {
				s.publishStateLocked(StateClipboard, text)
			}
		}
	}
	for _, event := range audioEvents {
		event.Epoch = s.epoch
		s.publishAudioLocked(event)
	}
	if checkSync {
		s.watchSynchronizedOutputLocked()
	}
	s.publishAlertsLocked(notifications, rang, readAt)
	s.publishCommandAlertsLocked(commandAlerts, readAt)
	if progressChanged {
		s.publishProgressLocked(progress, readAt)
	}
	s.mu.Unlock()
	for _, command := range fileCommands {
		if s.manager != nil && s.manager.Files != nil {
			s.manager.Files.Handle(s.workspaceID, s.paneID, s.epoch, command, s.queueFileReply)
		}
	}
	if len(replies) > 0 {
		_, _ = s.Write(replies)
	}
}

func (s *ManagedSession) enqueueLocked(sub *subscriber, chunk []byte) {
	if sub.done || sub.paused {
		return
	}
	// A client this far behind has already lost more than the replay log
	// would hold for it. Ending the connection hands the problem to the
	// browser, which reattaches and is told what it missed.
	if sub.limit > 0 && sub.bytes+len(chunk) > sub.limit {
		sub.overrun = true
		s.releaseLocked(sub)
		return
	}
	sub.pending = append(sub.pending, chunk)
	sub.bytes += len(chunk)
	select {
	case sub.wake <- struct{}{}:
	default:
	}
}

// releaseLocked retires a subscriber: no more output is queued for it, and
// its pump is woken to finish and close the channel its reader ranges over.
func (s *ManagedSession) releaseLocked(sub *subscriber) {
	if _, ok := s.subscribers[sub]; !ok {
		return
	}
	delete(s.subscribers, sub)
	clear(sub.filePending)
	sub.filePending = nil
	sub.fileBytes = 0
	if sub.fileClient != "" {
		client, generation, handoff := sub.fileClient, sub.fileGeneration, sub.fileHandoff
		go func() {
			if s.manager != nil && s.manager.Files != nil {
				s.manager.Files.Detach(s.workspaceID, s.paneID, s.epoch, client, generation, handoff)
			}
		}()
	}
	clear(sub.audioPending)
	sub.audioPending = nil
	sub.audioBytes = 0
	sub.audioEnabled = false
	sub.alertPending = nil
	sub.progressPending = nil
	sub.focused = false
	if sub.overrun {
		// Nothing queued is worth delivering to a client that is going to
		// reattach and be resynchronised anyway.
		clear(sub.pending)
		sub.pending = nil
		sub.bytes = 0
	}
	sub.done = true
	select {
	case sub.wake <- struct{}{}:
	default:
	}
}

func (s *ManagedSession) finish() {
	if s.manager != nil && s.manager.Files != nil {
		s.manager.Files.CancelSession(s.workspaceID, s.paneID, s.epoch)
	}
	if s.closed.Swap(true) {
		return
	}
	s.mu.Lock()
	for sub := range s.subscribers {
		// Whatever is still queued is output the shell produced; a client
		// gets it before its channel closes.
		s.releaseLocked(sub)
	}
	if s.core != nil {
		s.core.Close()
		s.core = nil
	}
	s.stateEvents = nil
	s.stateBytes = 0
	s.mu.Unlock()
	if s.manager != nil {
		s.manager.remove(s.workspaceID, s.paneID, s)
	}
}

// OutputTimingFor reports when an output event was read from the PTY and
// queued for clients. Only recent events are retained.
func (s *ManagedSession) OutputTimingFor(sequence uint64) (OutputTiming, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	timing := s.outputTimings[sequence%outputTimingSlots]
	return timing, sequence != 0 && timing.Sequence == sequence
}

// ClockUs reads the clock used by OutputTiming.
func (s *ManagedSession) ClockUs() int64 {
	return time.Since(s.started).Microseconds()
}

func sessionKey(workspaceID, paneID string) string {
	return workspaceID + "\x00" + paneID
}

func (s *ManagedSession) isClosed() bool {
	if s == nil {
		return true
	}
	return s.closed.Load()
}
