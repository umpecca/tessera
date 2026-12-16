// Shared inbound byte budget with independent, ordered WebSocket streams.
// This function also runs inside Playwright, so keep it self-contained.
export function orderedLink(bytesPerMs, now = () => performance.now(), later = setTimeout) {
  let available = 0;
  return function stream() {
    const queue = [];
    function drain() {
      while (queue.length) {
        const wait = queue[0].due - now();
        if (wait > 0) {
          later(drain, Math.ceil(wait));
          return;
        }
        queue.shift().deliver();
      }
    }
    return (bytes, delay, deliver) => {
      available = Math.max(now(), available) + bytes / bytesPerMs;
      const due = Math.max(queue.at(-1)?.due ?? 0, available + delay);
      queue.push({ due, deliver });
      // Independent timers with identical deadlines can fire out of order.
      if (queue.length === 1) drain();
      return due;
    };
  };
}
