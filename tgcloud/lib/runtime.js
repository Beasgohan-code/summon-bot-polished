// runtime.js — clock and process stats that work on Telegram Serverless.
//
// The serverless runtime has no guaranteed global `process`, and `performance`
// may be missing too. Reading either at module load crashes the whole router,
// so every read goes through these helpers, is made only inside a command, and
// falls back to a safe value when the runtime doesn't provide it.

const proc = typeof globalThis.process !== 'undefined' ? globalThis.process : null;

/** Milliseconds with sub-millisecond precision when available. */
export function nowMs() {
  const perf = globalThis.performance;
  return typeof perf?.now === 'function' ? perf.now() : Date.now();
}

/** Node version string, or 'n/a' on runtimes without one. */
export function processVersion() {
  return typeof proc?.version === 'string' ? proc.version : 'n/a';
}

/** Process uptime in seconds, or null when unavailable. */
export function processUptimeSec() {
  return typeof proc?.uptime === 'function' ? proc.uptime() : null;
}

/** Memory usage in bytes ({ rss, heapUsed }), or null when unavailable. */
export function memoryUsage() {
  if (typeof proc?.memoryUsage !== 'function') return null;
  const m = proc.memoryUsage();
  return { rss: m.rss ?? 0, heapUsed: m.heapUsed ?? 0 };
}

// CPU% is measured since the previous call, like Fiona's psutil cpu_percent(interval=None).
let cpuSample = null;

/** CPU percent since the last call (0 on the first call), or null when unavailable. */
export function cpuPercent() {
  if (typeof proc?.cpuUsage !== 'function') return null;
  const usage = proc.cpuUsage();
  const at = nowMs();
  const prev = cpuSample;
  cpuSample = { usage, at };
  if (!prev) return 0;
  const wallUs = (at - prev.at) * 1000;
  const cpuUs = (usage.user - prev.usage.user) + (usage.system - prev.usage.system);
  return wallUs > 0 ? Math.min(100, Math.max(0, (cpuUs / wallUs) * 100)) : 0;
}
