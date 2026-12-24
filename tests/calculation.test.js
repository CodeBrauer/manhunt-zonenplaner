import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCalculation } from '../src/calculation.js';

const AREA = [[[[0, 0]]]];

let workers;
let answer;
let onDone;
let calculation;

class FakeWorker {
  constructor() {
    workers.push(this);
  }

  postMessage(message) {
    this.lastMessage = message;
    if (message.multiPolygon) answer?.(this, message);
  }

  terminate() {
    this.isTerminated = true;
  }

  reply(data) {
    this.onmessage({ data: { id: this.lastMessage.id, ...data } });
  }
}

beforeEach(() => {
  workers = [];
  answer = undefined;
  onDone = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  calculation = createCalculation({ onProgress() {}, onDone, onChange() {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createCalculation', () => {
  it('sets a failure after the second error and recovers with a manual start', () => {
    answer = (worker) => worker.reply({ error: 'offline' });
    calculation.start('zone', AREA);
    expect(calculation.isRetry).toBe(true);
    expect(calculation.failure).toBeUndefined();
    vi.advanceTimersByTime(2000);
    expect(calculation.failure.message).toBe('offline');
    expect(calculation.isRunning).toBe(false);

    answer = (worker) => worker.reply({ result: 'values' });
    calculation.start('zone', AREA);
    expect(onDone.mock.calls).toEqual([['zone', 'values']]);
    expect(calculation.failure).toBeUndefined();
    expect(calculation.isRunning).toBe(false);
  });

  it('delivers the result of the second attempt', () => {
    answer = (worker) => {
      answer = () => worker.reply({ result: 'values' });
      worker.reply({ error: 'offline' });
    };
    calculation.start('zone', AREA);
    vi.advanceTimersByTime(2000);
    expect(onDone).toHaveBeenCalledOnce();
    expect(calculation.failure).toBeUndefined();
  });

  it('replaces a crashed worker', () => {
    calculation.start('zone', AREA);
    workers[0].onerror({ message: 'boom' });
    expect(workers[0].isTerminated).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(workers).toHaveLength(2);
    workers[1].onerror({});
    expect(calculation.failure.message).toBe('Worker crashed');
  });

  it('counts silence as a failure, but not slow progress', () => {
    calculation.start('zone', AREA);
    vi.advanceTimersByTime(44000);
    workers[0].reply({ progress: 0.5 });
    vi.advanceTimersByTime(44000);
    expect(calculation.isRetry).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(calculation.isRetry).toBe(true);
    vi.advanceTimersByTime(2000 + 45000);
    expect(calculation.failure.message).toBe('No progress');
  });

  it('stops the retry and drops late answers when the area changes', () => {
    calculation.start('zone', AREA);
    const { id } = workers[0].lastMessage;
    workers[0].reply({ error: 'offline' });
    calculation.keepOnly('other zone');
    vi.advanceTimersByTime(60000);
    expect(calculation.isRunning).toBe(false);
    expect(calculation.failure).toBeUndefined();
    workers[0].onmessage({ data: { id, result: 'values' } });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('only takes the answer for the latest area', () => {
    calculation.start('first', AREA);
    const { id } = workers[0].lastMessage;
    calculation.start('second', AREA);
    workers[0].onmessage({ data: { id, result: 'old' } });
    expect(onDone).not.toHaveBeenCalled();
    workers[0].reply({ result: 'new' });
    expect(onDone.mock.calls).toEqual([['second', 'new']]);
  });

  it('forgets a failure only when the area changes', () => {
    answer = (worker) => worker.reply({ error: 'offline' });
    calculation.start('zone', AREA);
    vi.advanceTimersByTime(2000);
    calculation.keepOnly('zone');
    expect(calculation.failure).toBeDefined();
    calculation.keepOnly(undefined);
    expect(calculation.failure).toBeUndefined();
  });
});
