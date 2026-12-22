const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { AsyncLocalStorage } = require('async_hooks');
const { createLogger } = require('../common/logger');

const logger = createLogger('PerfLogger');

/**
 * Generation timings, one context PER JOB (GENERATION_SPEED.md, Part 3).
 *
 * The module exports one object, but the steps, ids and start time live in the context of
 * the generation that is running (AsyncLocalStorage): `runJob(meta, fn)` gives `fn` and
 * everything it awaits its own context, so concurrent generations no longer reset or
 * mix each other's steps (they did: `initGeneration` cleared the shared list). Code that
 * runs outside a job uses a default context, as before.
 *
 * The log file is shared but written one whole line at a time (appendFile, every line
 * tagged with its generation id): no shared stream that one job's finish() could end
 * under another (a "write after end" / ENOENT stream error before).
 *
 * `measureCommand` runs a command WITHOUT blocking the event loop (spawn), so the backend
 * keeps answering while a build runs; `measureSync` (execSync) is kept for short commands.
 */
class PerfLogger {
  constructor() {
    this.logFilePath = path.join(process.cwd(), 'generation-performance.log');
    this.metricsFilePath = path.join(process.cwd(), 'generation-metrics.json');
    this._store = new AsyncLocalStorage();
    this._default = this._newContext({});
    this._metricsWrite = Promise.resolve();
  }

  _newContext({ generationId = null, licenseId = null, clientId = null }) {
    return { generationId, licenseId, clientId, steps: [], totalStart: Date.now() };
  }

  _ctx() {
    return this._store.getStore() || this._default;
  }

  // The current job's values (read by index.js and the measurement scripts).
  get steps() { return this._ctx().steps; }
  set steps(value) { this._ctx().steps = value; }
  get generationId() { return this._ctx().generationId; }
  get licenseId() { return this._ctx().licenseId; }
  get clientId() { return this._ctx().clientId; }
  get totalStart() { return this._ctx().totalStart; }

  /** Runs `fn` with its own timing context (one per generation). */
  runJob(meta, fn) {
    return this._store.run(this._newContext(meta), fn);
  }

  initGeneration({ generationId, licenseId, clientId }) {
    const ctx = this._ctx();
    Object.assign(ctx, { generationId, licenseId, clientId, steps: [], totalStart: Date.now() });

    const header = `
============================================================
  GENERATION START
  ID:       ${generationId}
  License:  ${licenseId}
  Client:   ${clientId}
  Time:     ${new Date().toISOString()}
============================================================
`;
    this._writeToFile(header);
    logger.info(header.trim());
  }

  _writeToFile(text) {
    const tag = this._ctx().generationId ? `[${this._ctx().generationId}] ` : '';
    const lines = String(text).split('\n').map((l) => (l ? tag + l : l)).join('\n');
    // One append per call: no shared stream to end under another job.
    fs.appendFile(this.logFilePath, lines + '\n', () => { /* silent - never break generation over logging */ });
  }

  _formatMs(ms) {
    if (ms >= 60000) {
      const m = Math.floor(ms / 60000);
      const s = Math.round((ms % 60000) / 1000);
      return `${m}m ${s}s`;
    }
    return `${Math.round(ms)} ms`;
  }

  async measure(name, fn) {
    const t0 = performance.now();
    try {
      const result = await fn();
      this._record(name, t0, performance.now(), 'OK');
      return result;
    } catch (error) {
      this._record(name, t0, performance.now(), 'FAIL');
      throw error;
    }
  }

  measureSync(name, command, options = {}) {
    const t0 = performance.now();
    const { execSync } = require('child_process');
    const cwd = options.cwd || process.cwd();
    try {
      const stdout = execSync(command, {
        cwd,
        stdio: options.stdio || 'pipe',
        timeout: options.timeout || 600000,
        encoding: 'utf8',
        maxBuffer: 1024 * 1024 * 10,
        shell: options.shell || false,
        env: options.env || { ...process.env },
        ...options.execOptions
      });
      this._record(name, t0, performance.now(), 'OK');
      return stdout;
    } catch (error) {
      this._record(name, t0, performance.now(), 'FAIL');
      // Re-throw only if options.throws !== false
      if (options.throws !== false) {
        throw error;
      }
      return '';
    }
  }

  /**
   * Runs `command` without blocking the event loop. Resolves with its output (the last
   * 64 KB); rejects with an Error carrying `status` and the output tail unless the exit
   * code is in `okExitCodes` (default [0]; robocopy uses 0-7).
   */
  measureCommand(name, command, options = {}) {
    const t0 = performance.now();
    const okExitCodes = options.okExitCodes || [0];
    const keepBytes = 64 * 1024;
    return new Promise((resolve, reject) => {
      const child = spawn(command, {
        cwd: options.cwd || process.cwd(),
        env: options.env || { ...process.env },
        shell: options.shell === false ? false : true,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      const keep = (chunk) => { output = (output + chunk.toString()).slice(-keepBytes); };
      child.stdout.on('data', keep);
      child.stderr.on('data', keep);
      const timer = setTimeout(() => {
        child.kill();
        keep(`\n[timeout after ${options.timeout} ms]`);
      }, options.timeout || 600000);
      const finish = (code, error) => {
        clearTimeout(timer);
        const ok = !error && okExitCodes.includes(code);
        this._record(name, t0, performance.now(), ok ? 'OK' : 'FAIL');
        if (ok || options.throws === false) return resolve(output);
        const failure = error || new Error(`${name} failed (exit ${code}): ${output.slice(-2000)}`);
        failure.status = code;
        failure.output = output;
        return reject(failure);
      };
      child.on('error', (error) => finish(null, error));
      child.on('close', (code) => finish(code, null));
    });
  }

  _record(name, t0, t1, status) {
    const durationMs = t1 - t0;
    this._ctx().steps.push({
      name,
      durationMs,
      status,
      timestamp: new Date().toISOString()
    });

    const line = `[GENERATION] ${name.padEnd(45)} ${this._formatMs(durationMs).padStart(10)}  ${status}`;
    logger.info(line);
    this._writeToFile(line);
  }

  finishGeneration() {
    const ctx = this._ctx();
    const totalMs = Date.now() - ctx.totalStart;
    const totalLine = `[GENERATION] ${'Total Generation'.padEnd(45)} ${this._formatMs(totalMs).padStart(10)}  OK`;
    logger.info(totalLine);
    this._writeToFile(totalLine);

    const footer = `
------------------------------------------------------------
  GENERATION COMPLETE
  ID:       ${ctx.generationId}
  Total:    ${this._formatMs(totalMs)}
  Steps:    ${ctx.steps.length}
  Time:     ${new Date().toISOString()}
------------------------------------------------------------
`;
    this._writeToFile(footer);
    this._saveMetrics(totalMs);
    this._printReport(totalMs);
  }

  _saveMetrics(totalMs) {
    const ctx = this._ctx();
    const metrics = {
      generationId: ctx.generationId,
      licenseId: ctx.licenseId,
      clientId: ctx.clientId,
      startTime: new Date(ctx.totalStart).toISOString(),
      endTime: new Date().toISOString(),
      totalDurationMs: totalMs,
      totalDurationSec: Math.round(totalMs / 10) / 100,
      steps: ctx.steps.map(s => ({
        name: s.name,
        durationMs: Math.round(s.durationMs),
        percentage: totalMs > 0 ? Math.round(s.durationMs / totalMs * 10000) / 100 : 0,
        status: s.status
      })),
      timestamp: new Date().toISOString()
    };
    // Read-modify-write of the shared metrics file, one job at a time (in this process).
    this._metricsWrite = this._metricsWrite.then(() => {
      try {
        let allMetrics = [];
        try {
          if (fs.existsSync(this.metricsFilePath)) allMetrics = JSON.parse(fs.readFileSync(this.metricsFilePath, 'utf8'));
        } catch { }
        if (!Array.isArray(allMetrics)) allMetrics = [];
        allMetrics.push(metrics);
        if (allMetrics.length > 100) allMetrics = allMetrics.slice(-100);
        fs.writeFileSync(this.metricsFilePath, JSON.stringify(allMetrics, null, 2));
      } catch (err) {
        logger.warn('Could not save generation metrics:', err.message);
      }
    });
  }

  _printReport(totalMs) {
    const ctx = this._ctx();
    if (ctx.steps.length === 0) return;
    const report = [];
    report.push('');
    report.push('='.repeat(70));
    report.push('  BUILD PERFORMANCE REPORT');
    report.push('  Generation ID: ' + ctx.generationId);
    report.push('='.repeat(70));
    const sorted = [...ctx.steps].sort((a, b) => b.durationMs - a.durationMs).slice(0, 8);
    for (const s of sorted) {
      const pct = totalMs > 0 ? (s.durationMs / totalMs * 100).toFixed(1) : '0.0';
      report.push(`  ${s.name.padEnd(48)} ${this._formatMs(s.durationMs).padStart(10)}  ${pct.padStart(5)}%`);
    }
    const reportText = report.join('\n');
    logger.info('\n' + reportText);
    this._writeToFile(reportText);
  }
}

module.exports = new PerfLogger();
