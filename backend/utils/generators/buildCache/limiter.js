/**
 * A small in-process limit on concurrent full builds (GENERATION_SPEED.md, Part 3):
 * at most `max` run at once; the others wait in arrival order (FIFO).
 * GENERATE_MAX_FULL_BUILDS sets the backend's limit (default 2).
 */

function createLimiter(max = 2) {
  const limit = Math.max(1, Number(max) || 1);
  let running = 0;
  const queue = [];

  const next = () => {
    if (running >= limit || queue.length === 0) return;
    running += 1;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        running -= 1;
        next();
      });
  };

  return {
    /** Runs `fn` when a slot is free; resolves with its result. */
    run(fn) {
      return new Promise((resolve, reject) => {
        queue.push({ fn, resolve, reject });
        next();
      });
    },
    get running() { return running; },
    get waiting() { return queue.length; },
    limit,
  };
}

const fullBuildLimiter = createLimiter(process.env.GENERATE_MAX_FULL_BUILDS || 2);

module.exports = { createLimiter, fullBuildLimiter };
