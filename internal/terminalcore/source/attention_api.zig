// Tessera focus reports (mode 1004), colour scheme reports (CSI ? 996 n and
// mode 2031), bells and desktop notifications (OSC 9 and OSC 777). The
// pinned API dropped all of them. Replies go to the response buffer like any
// other; the host's core is the one whose replies reach the shell.

/// Whether a browser has the pane focused. With mode 1004 on, a change is
/// reported to the program as CSI I or CSI O.
pub fn focus(ptr: ?*anyopaque, focused: u32) callconv(.c) void {
    const w: *TerminalWrapper = @ptrCast(@alignCast(ptr orelse return));
    const value = focused != 0;
    if (w.terminal.flags.focused == value) return;
    w.terminal.flags.focused = value;
    if (w.terminal.modes.get(.focus_event)) w.stream.handler.reportFocus() catch {};
}

/// Counts BEL characters outside other sequences, wrapping.
pub fn bell_count(ptr: ?*anyopaque) callconv(.c) u32 {
    const w: *const TerminalWrapper = @ptrCast(@alignCast(ptr orelse return 0));
    return w.stream.handler.bell_count;
}

/// Drains queued notifications, each a little-endian u32 length and then
/// the title, a zero byte and the body.
pub fn notification_read(ptr: ?*anyopaque, out: [*]u8, capacity: u32) callconv(.c) u32 {
    const w: *TerminalWrapper = @ptrCast(@alignCast(ptr orelse return 0));
    const buffer = &w.stream.handler.notifications;
    const count = @min(capacity, buffer.items.len);
    @memcpy(out[0..count], buffer.items[0..count]);
    std.mem.copyForwards(u8, buffer.items, buffer.items[count..]);
    buffer.shrinkRetainingCapacity(buffer.items.len - count);
    return @intCast(count);
}

/// Host writes can skip polling when no queue has data and all observed
/// counters are current. Check after parsing, including effects completed
/// by a fragment or queued before this write. This never drains a queue.
pub fn host_write(ptr: ?*anyopaque, data: [*]const u8, len: usize, bells: u32, progress_seen: u32, starts: u32) callconv(.c) u32 {
    write(ptr, data, len);
    const w: *const TerminalWrapper = @ptrCast(@alignCast(ptr orelse return 0));
    const h = &w.stream.handler;
    // Bit assignments match terminalcore.PendingEffects in Go.
    var pending: u32 = 0;
    if (w.response_buffer.items.len != 0) pending |= 1 << 0;
    if (h.clipboard.items.len != 0) pending |= 1 << 1;
    if (h.audio.bytes.items.len != h.audio.offset) pending |= 1 << 2;
    if (h.files.bytes.items.len != h.files.offset) pending |= 1 << 3;
    if (h.notifications.items.len != 0 or h.bell_count != bells) pending |= 1 << 4;
    if (h.commands.items.len != 0) pending |= 1 << 5;
    if (h.progress_revision != progress_seen) pending |= 1 << 6;
    if (h.synchronized_output_starts != starts) pending |= 1 << 7;
    return pending;
}

/// These five queues are drained locally by processTerminalResponses.
/// The host owns the effects. Inspect without consuming any bytes.
pub fn browser_has_responses(ptr: ?*anyopaque) callconv(.c) u32 {
    const w: *const TerminalWrapper = @ptrCast(@alignCast(ptr orelse return 0));
    const h = &w.stream.handler;
    return @intFromBool(w.response_buffer.items.len != 0 or
        h.clipboard.items.len != 0 or
        h.audio.bytes.items.len != h.audio.offset or
        h.files.bytes.items.len != h.files.offset or
        h.notifications.items.len != 0);
}

/// Compare against the browser's last observed values, including changes
/// made outside the most recent write. Reverse video has no color revision.
pub fn browser_metadata_changes(ptr: ?*anyopaque, title: u32, pwd: u32, pointer: u32, colors: u32, reverse: u32, cursor: u32) callconv(.c) u32 {
    const w: *const TerminalWrapper = @ptrCast(@alignCast(ptr orelse return 0));
    // Bit assignments match Terminal.write in web/terminal-entry.js.
    var changes: u32 = 0;
    if (sixel_title_revision(ptr) != title) changes |= 1;
    if (pwd_revision(ptr) != pwd) changes |= 2;
    if (mouse_shape(ptr) != pointer) changes |= 4;
    if (color_revision(ptr) != colors or w.terminal.modes.get(.reverse_colors) != (reverse != 0)) changes |= 8;
    if (cursor_style(ptr) != cursor) changes |= 16;
    return changes;
}
