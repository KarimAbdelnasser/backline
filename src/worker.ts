import { config } from './config';
import { ackJob, claimJobs, failJob, type JobRow } from './modules/queues';
import { dispatchEvent, sweepDeliveries } from './modules/webhooks';
import { rid } from './util';

/**
 * In-process worker: claims due jobs under lease and runs them, then sweeps
 * due webhook deliveries (retries whose dispatch job already completed).
 * Start/stop are explicit so tests and shutdown can control it.
 *
 * Job handlers:
 *  - webhook.dispatch {eventId} — deliver that event's due deliveries
 *    (this is the tail of the charge -> event -> job -> webhook flow).
 *  - anything else — simulated work: payload.fail_times makes the first N
 *    attempts throw (jobline's demo handler), payload.fail always throws,
 *    otherwise the job succeeds echoing its payload.
 */
export async function runJobHandler(job: JobRow): Promise<unknown> {
  const p = job.payload || {};
  if (job.type === 'webhook.dispatch') {
    return dispatchEvent(String(p.eventId));
  }
  if (p.fail === true) throw new Error(String(p.error || 'job failed (payload.fail)'));
  const failTimes = Number(p.fail_times || 0);
  if (job.attempts <= failTimes) {
    throw new Error(`simulated failure on attempt ${job.attempts} (fail_times=${failTimes})`);
  }
  return { ok: true, type: job.type, echo: p };
}

export interface TickSummary {
  claimed: number;
  succeeded: number;
  retrying: number;
  dead: number;
  deliveriesAttempted: number;
}

const workerId = 'worker_' + rid('w').slice(2);

export async function workerTick(limit = 10): Promise<TickSummary> {
  const jobs = await claimJobs(limit, workerId);
  const summary: TickSummary = { claimed: jobs.length, succeeded: 0, retrying: 0, dead: 0, deliveriesAttempted: 0 };
  for (const job of jobs) {
    try {
      const result = await runJobHandler(job);
      await ackJob(job, result);
      summary.succeeded++;
    } catch (e) {
      const outcome = await failJob(job, e instanceof Error ? e.message : String(e));
      summary[outcome]++;
    }
  }
  summary.deliveriesAttempted = await sweepDeliveries(20);
  return summary;
}

let timer: NodeJS.Timeout | null = null;
let running = false;

export function startWorker(intervalMs = config.workerIntervalMs): void {
  if (timer) return;
  const loop = async () => {
    if (running) return; // never overlap ticks
    running = true;
    try {
      await workerTick();
    } catch (e) {
      console.error('[backline] worker tick failed', e);
    } finally {
      running = false;
    }
  };
  timer = setInterval(loop, intervalMs);
  timer.unref?.();
  void loop();
}

export function stopWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
