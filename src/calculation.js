const AUTOMATIC_RETRIES = 1;
const RETRY_DELAY_MS = 2000;
/** Without any progress for this long, a calculation counts as failed. */
const STALL_MS = 45000;

const createWorker = () =>
  new Worker(new URL('./stats.worker.js', import.meta.url), { type: 'module' });

/**
 * Runs the statistics in a worker, one area at a time. A failed run is repeated on its own.
 * If that fails too, `failure` is set until the next start.
 */
export function createCalculation({ onProgress, onDone, onChange }) {
  let worker;
  let job;
  let failure;
  let timer;
  let lastId = 0;

  function stopWorker() {
    worker?.terminate();
    worker = undefined;
  }

  function watch() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stopWorker();
      fail('No progress');
    }, STALL_MS);
  }

  function fail(message) {
    clearTimeout(timer);
    if (!job) return;
    console.error(`Calculation failed in attempt ${job.attempt}`, message);
    if (job.attempt <= AUTOMATIC_RETRIES) {
      job = { ...job, attempt: job.attempt + 1 };
      timer = setTimeout(run, RETRY_DELAY_MS);
    } else {
      failure = { key: job.key, message };
      job = undefined;
    }
    onChange();
  }

  function onMessage({ data }) {
    if (data.id !== job?.id) return;
    if (data.error) return fail(data.error);
    if (data.progress !== undefined) {
      watch();
      return onProgress(data.progress);
    }
    clearTimeout(timer);
    const { key } = job;
    job = undefined;
    return onDone(key, data.result);
  }

  function run() {
    if (!worker) {
      worker = createWorker();
      worker.onmessage = onMessage;
      worker.onerror = ({ message }) => {
        stopWorker();
        fail(message || 'Worker crashed');
      };
    }
    job = { ...job, id: ++lastId };
    onProgress(0);
    watch();
    worker.postMessage({ id: job.id, multiPolygon: job.area });
  }

  return {
    start(key, area) {
      clearTimeout(timer);
      failure = undefined;
      job = { key, area, attempt: 1 };
      run();
      onChange();
    },
    /** Stop a run for another area and forget its failure. */
    keepOnly(key) {
      if (failure && failure.key !== key) failure = undefined;
      if (!job || job.key === key) return;
      clearTimeout(timer);
      job = undefined;
      worker?.postMessage({ id: ++lastId });
    },
    get isRunning() {
      return Boolean(job);
    },
    get isRetry() {
      return job?.attempt > 1;
    },
    get failure() {
      return failure;
    },
  };
}
