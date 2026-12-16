// While output keeps arriving, a paint waits for this much silence so a frame
// split across many writes is drawn once, but never longer than the hold cap.
export const outputQuietMilliseconds = 3;
export const outputHoldMilliseconds = 16;
const defaultTimeBudgetMilliseconds = 6;
const inactivePaintInterval = 1000 / 30;
// A write near the deadline can request the next refresh itself. Leave the
// fallback timer closer to the deadline so busy streams rarely need it.
const frameLeadMilliseconds = 14;
const timerLeadMilliseconds = 3;

function cappedOutput(terminal, entry, active, now) {
  return entry.holdStartedAt !== null && terminal !== active && terminal.paintCoalescing
    && now >= (terminal.interactivePaintUntil || 0)
    && !terminal.fullRedrawPending && !terminal.onRecoveryPaint
    && (!terminal.paintFPSLimit || terminal.paintFPSLimit > 30);
}

export class TerminalRenderScheduler {
  constructor(options = {}) {
    this.requestFrame = options.requestFrame
      || ((callback) => globalThis.requestAnimationFrame(callback));
    this.cancelFrame = options.cancelFrame
      || ((frameID) => globalThis.cancelAnimationFrame(frameID));
    this.entries = new Map();
    this.paintOrder = new Set();
    this.pending = new Set();
    this.frameID = null;
    this.timerID = null;
    this.wakeAt = 0;
    this.setTimer = options.setTimer || ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer || (id => clearTimeout(id));
    this.enabled = true;
    this.now = options.now || (() => performance.now());
    this.timeBudgetMilliseconds = options.timeBudgetMilliseconds ?? defaultTimeBudgetMilliseconds;
    this.activeTerminal = null;
    this.backgroundFirst = false;
    this.rendering = false;
  }

  register(terminal, render) {
    this.paintOrder.add(terminal);
    this.entries.set(terminal, {
      continuous: false,
      paused: false,
      render,
      nextPaint: null,
      lastPaintAt: -Infinity,
      lastOutputAt: 0,
      holdStartedAt: null,
      metricsEnabled: false,
      frames: 0,
      totalMs: 0,
      maxMs: 0,
      recentPaints: [],
    });
    this.request(terminal);
  }

  unregister(terminal) {
    this.setActive(terminal, false);
    this.entries.delete(terminal);
    this.paintOrder.delete(terminal);
    this.pending.delete(terminal);
    this.cancelFrameIfIdle();
  }

  request(terminal) {
    const entry = this.entries.get(terminal);
    if (!entry || entry.paused) {
      return;
    }
    this.pending.add(terminal);
    this.scheduleFrame();
  }

  noteOutput(terminal) {
    const entry = this.entries.get(terminal);
    if (!entry || entry.paused) return;
    if (!terminal.paintCoalescing) return this.request(terminal);
    entry.lastOutputAt = this.now();
    entry.holdStartedAt ??= entry.lastOutputAt;
    if (this.timerID !== null && this.pending.has(terminal)
      && cappedOutput(terminal, entry, this.activeTerminal, entry.lastOutputAt)
      && entry.lastOutputAt < this.wakeAt) return;
    this.pending.add(terminal);
    this.scheduleFrame(true);
  }

  setContinuous(terminal, continuous) {
    const entry = this.entries.get(terminal);
    if (!entry) {
      return;
    }
    entry.continuous = Boolean(continuous);
    if (entry.continuous && !entry.paused) {
      this.scheduleFrame();
    } else {
      this.cancelFrameIfIdle();
    }
  }

  setActive(terminal, active) {
    if (active ? this.activeTerminal === terminal : this.activeTerminal !== terminal) return;
    if (active && (!this.entries.has(terminal) || this.entries.get(terminal).paused)) return;
    this.activeTerminal = active ? terminal : null;
    this.backgroundFirst = false;
    if (active) this.wakePending(terminal);
  }

  wakePending(terminal) {
    if (this.timerID !== null && this.pending.has(terminal)) this.scheduleFrame();
  }

  setPaused(terminal, paused) {
    const entry = this.entries.get(terminal);
    if (!entry) {
      return;
    }
    const next = Boolean(paused);
    if (entry.paused === next) {
      return;
    }
    entry.paused = next;
    entry.lastPaintAt = -Infinity;
    entry.nextPaint = null;
    this.pending.delete(terminal);
    if (next) {
      this.setActive(terminal, false);
      this.cancelFrameIfIdle();
    } else {
      this.request(terminal);
    }
  }

  setEnabled(enabled) {
    const next = Boolean(enabled);
    if (this.enabled === next) {
      return;
    }
    this.enabled = next;
    if (!next) {
      this.cancelTimer();
      if (this.frameID !== null) {
        this.cancelFrame(this.frameID);
        this.frameID = null;
      }
      return;
    }
    for (const [terminal, entry] of this.entries) {
      entry.nextPaint = null;
      if (!entry.paused) {
        this.pending.add(terminal);
      }
    }
    this.scheduleFrame();
  }

  setMetricsEnabled(terminal, enabled) {
    const entry = this.entries.get(terminal);
    if (!entry) return;
    const next = Boolean(enabled);
    if (entry.metricsEnabled === next) return;
    entry.metricsEnabled = next;
    if (next) {
      entry.frames = 0;
      entry.totalMs = 0;
      entry.maxMs = 0;
      entry.recentPaints = [];
    }
  }

  cancelTimer() {
    if (this.timerID === null) return;
    this.clearTimer(this.timerID);
    this.timerID = null;
  }

  backgroundDeadline(now) {
    let deadline = Infinity;
    for (const [terminal, entry] of this.entries) {
      if (entry.paused) continue;
      if (entry.continuous) return 0;
      if (!this.pending.has(terminal)) continue;
      if (!cappedOutput(terminal, entry, this.activeTerminal, now)) return 0;
      deadline = Math.min(deadline, entry.lastPaintAt + inactivePaintInterval);
    }
    return deadline;
  }

  scheduleFrame(allowDelay = false) {
    if (!this.enabled || this.rendering || this.frameID !== null || !this.hasWork()) {
      return;
    }
    this.cancelTimer();
    // Share one wakeup only when every pending pane is waiting on the cap.
    if (allowDelay && this.pending.size && !this.pending.has(this.activeTerminal)) {
      const now = this.now();
      const deadline = this.backgroundDeadline(now);
      this.wakeAt = deadline - frameLeadMilliseconds;
      if (now < this.wakeAt) {
        this.timerID = this.setTimer(() => {
          this.timerID = null;
          this.scheduleFrame();
        }, deadline - now - timerLeadMilliseconds);
        return;
      }
    }
    this.frameID = this.requestFrame(timestamp => this.renderFrame(timestamp));
  }

  renderFrame(timestamp = this.now()) {
    this.frameID = null;
    if (!this.enabled) {
      return;
    }

    const requested = [];
    for (const terminal of this.paintOrder) {
      const entry = this.entries.get(terminal);
      if (!entry.paused && (entry.continuous || this.pending.has(terminal))) requested.push(terminal);
    }
    this.pending = new Set();
    const active = this.activeTerminal;
    const activeIndex = requested.indexOf(active);
    if (activeIndex >= 0) {
      requested.splice(activeIndex, 1);
      requested.splice(this.backgroundFirst && requested.length ? 1 : 0, 0, active);
    }
    // One atomic paint needs no aggregate limit. Keep the ordinary single-pane
    // path free of clock reads unless FPS caps or diagnostics need them.
    const budgeted = requested.length > 1;
    const frameStartedAt = budgeted ? this.now() : 0;
    let next = 0, paintedActive = false, paintedBackground = false;
    this.rendering = true;
    try {
      while (next < requested.length && this.enabled) {
        const terminal = requested[next++];
        const entry = this.entries.get(terminal);
        if (!entry || entry.paused) continue;
        if (entry.holdStartedAt !== null) {
          const now = this.now();
          const typing = now < (terminal.interactivePaintUntil || 0);
          if (terminal.paintCoalescing && !typing
            && now - entry.lastOutputAt < outputQuietMilliseconds
            && now - entry.holdStartedAt < outputHoldMilliseconds) {
            this.pending.add(terminal);
            continue;
          }
          // Coalesce busy background output without dropping a write or
          // leaving stale regions on the canvas. Recheck visibility and
          // priority every frame, even if no more output arrives.
          if (cappedOutput(terminal, entry, active, now)
            && timestamp + 1 < entry.lastPaintAt + inactivePaintInterval) {
            this.pending.add(terminal);
            continue;
          }
          entry.holdStartedAt = null;
        }
        const cap = terminal.paintFPSLimit || 0;
        const interval = cap > 0 ? 1000 / cap : 0;
        const startedAt = interval || entry.metricsEnabled ? this.now() : 0;
        const interactive = interval > 0 && startedAt < (terminal.interactivePaintUntil || 0);
        // RAF timestamps share one clock across every terminal in the frame.
        // Keep the deadline anchored instead of accumulating callback delays.
        // A 1 ms allowance absorbs rounding at 30/60/120 Hz boundaries.
        if (interval && !interactive && entry.nextPaint !== null
          && timestamp + 1 < entry.nextPaint) {
          this.pending.add(terminal);
          continue;
        }
        if (!interval) entry.nextPaint = null;
        else if (interactive || entry.nextPaint === null || timestamp - entry.nextPaint >= interval) {
          // Rebase after idle periods; never replay a backlog of missed frames.
          entry.nextPaint = timestamp + interval;
        } else {
          entry.nextPaint += interval;
        }
        entry.lastPaintAt = timestamp;
        try { entry.render(); }
        finally {
          this.paintOrder.delete(terminal);
          if (this.entries.has(terminal)) this.paintOrder.add(terminal);
          if (terminal === active) paintedActive = true;
          else paintedBackground = true;
        }
        const measuredAt = budgeted || entry.metricsEnabled ? this.now() : 0;
        if (entry.metricsEnabled) {
          const duration = Math.max(0, measuredAt - startedAt);
          entry.frames++;
          entry.totalMs += duration;
          entry.maxMs = Math.max(entry.maxMs, duration);
          entry.recentPaints.push({ time: measuredAt, duration });
          while (entry.recentPaints.length > 4096
            || entry.recentPaints[0]?.time <= measuredAt - 5000) {
            entry.recentPaints.shift();
          }
        }
        if (budgeted && measuredAt - frameStartedAt >= this.timeBudgetMilliseconds) break;
      }
    } finally {
      // Keep deferred requests while the paint order rotates completed panes
      // to the back. Reentrant requests survive; removal or hiding drops them.
      const deferred = requested.slice(next).filter(terminal => {
        const entry = this.entries.get(terminal);
        return entry && !entry.paused;
      });
      this.pending = new Set([...deferred, ...this.pending]);
      if (active === this.activeTerminal) {
        if (paintedBackground) this.backgroundFirst = false;
        else if (paintedActive) this.backgroundFirst = [...this.pending].some(terminal => terminal !== active);
      }
      this.rendering = false;
      this.scheduleFrame(true);
    }
  }

  hasWork() {
    if (this.pending.size > 0) {
      return true;
    }
    for (const entry of this.entries.values()) {
      if (entry.continuous && !entry.paused) {
        return true;
      }
    }
    return false;
  }

  statistics(terminal) {
    const entry = this.entries.get(terminal);
    const recent = entry?.recentPaints.filter(paint => paint.time > this.now() - 5000) || [];
    const recentTotal = recent.reduce((sum, paint) => sum + paint.duration, 0);
    const recentStats = {
      fps: recent.length / 5,
      averageMs: recent.length ? recentTotal / recent.length : 0,
      maxMs: recent.reduce((peak, paint) => Math.max(peak, paint.duration), 0),
      paintMsPerSecond: recentTotal / 5,
    };
    return entry ? {
      frames: entry.frames,
      averageMs: entry.frames ? entry.totalMs / entry.frames : 0,
      maxMs: entry.maxMs,
      totalMs: entry.totalMs,
      recent: recentStats,
    } : { frames: 0, averageMs: 0, maxMs: 0, totalMs: 0, recent: recentStats };
  }

  cancelFrameIfIdle() {
    if (this.hasWork()) {
      return;
    }
    this.cancelTimer();
    if (this.frameID === null) return;
    this.cancelFrame(this.frameID);
    this.frameID = null;
  }
}
