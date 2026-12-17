/**
 * Lazy (asynchronous) replication of the catalogue (design section 6).
 *
 *   publishing region                         every other region
 *   -----------------                         ------------------
 *   change the course      \  one
 *   add to catalogue_change /  transaction
 *                                 ...later, the replicator...
 *                             reads the log  ->  writes the course  \  one
 *                                                saves its position /  transaction
 *
 * - Publishing never waits for another region, so it works even if one is down.
 * - Until the replicator has run, other regions show the previous version
 *   (eventual consistency).
 * - Each course has one publishing region, so two regions never make conflicting changes.
 * - A region that was down continues from its saved position when it is back.
 *
 * Personal data (accounts, homework, grades) is never replicated.
 */
import type { RegionCode } from '../config.js';
import { allRegionCodes, regionPool, withTransaction } from '../db/pools.js';
import { isConnectionError } from '../errors.js';
import * as repl from '../repositories/replicationRepository.js';

const BATCH_SIZE = 100;

export interface ReplicationReport {
  /** Number of changes copied, summed over all target regions. */
  copied: number;
  /** Routes that could not finish, e.g. because a region is down. They are retried on the next run. */
  problems: { source: RegionCode; target: RegionCode; reason: string }[];
}

/**
 * Copies all waiting changes between all regions, then returns.
 * One unreachable region does not stop the others.
 */
export async function replicateCatalogue(): Promise<ReplicationReport> {
  const regions = allRegionCodes();
  const routes = regions.flatMap((target) => regions.filter((r) => r !== target).map((source) => ({ source, target })));
  let copied = 0;

  // A curriculum can wait for a course that arrives on another route, so repeat while there is progress.
  for (;;) {
    const problems: ReplicationReport['problems'] = [];
    const counts = await Promise.all(routes.map(async ({ source, target }) => {
      const result = await copyRoute(source, target);
      if (result.problem) problems.push({ source, target, reason: result.problem });
      return result.copied;
    }));
    const progress = counts.reduce((a, b) => a + b, 0);
    copied += progress;
    if (!progress) return { copied, problems };
  }
}

/** Copies waiting changes from one region to another, oldest first, until done or stuck. */
async function copyRoute(source: RegionCode, target: RegionCode): Promise<{ copied: number; problem?: string }> {
  let copied = 0;
  try {
    for (;;) {
      const position = await repl.readPosition(regionPool(target), source);
      const changes = await repl.listChangesAfter(regionPool(source), position, BATCH_SIZE);
      if (!changes.length) return { copied };
      for (const change of changes) {
        const result = await copyChange(source, target, change);
        if (result === 'waiting') return { copied, problem: 'waiting for a course from another region' };
        if (result === 'copied') copied++;
      }
    }
  } catch (err) {
    return { copied, problem: isConnectionError(err) ? 'region unreachable' : (err as Error).message };
  }
}

/** Copies one change. The data and the new position are saved in one transaction. */
async function copyChange(
  source: RegionCode, target: RegionCode, change: repl.CatalogueChange,
): Promise<'copied' | 'done before' | 'waiting'> {
  return withTransaction(regionPool(target), async (tx) => {
    const position = await repl.lockPosition(tx, source);
    if (BigInt(position) >= BigInt(change.changeId)) return 'done before'; // another replicator was faster

    if (change.entity === 'course') {
      const copy = await repl.readCourse(regionPool(source), change.entityId);
      if (copy) await repl.writeCourse(tx, copy);
    } else {
      const copy = await repl.readCurriculum(regionPool(source), change.entityId);
      if (copy && !(await repl.hasCoursesOf(tx, copy))) return 'waiting';
      if (copy) await repl.writeCurriculum(tx, copy);
    }
    await repl.savePosition(tx, source, change.changeId);
    return 'copied';
  });
}

/**
 * Runs replicateCatalogue again and again in the background, `intervalMs` after the previous run.
 * Logs copied changes, and a problem once when it starts and once when it is solved.
 * @returns stop function; resolves when the current run has finished
 */
export function startReplicator(intervalMs: number, log: (message: string) => void = console.log): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastProblems = '';

  const run = async (): Promise<void> => {
    try {
      const { copied, problems } = await replicateCatalogue();
      if (copied) log(`Replication: ${copied} catalogue change(s) copied`);
      const text = problems.map((p) => `${p.source} -> ${p.target}: ${p.reason}`).sort().join('; ');
      if (text !== lastProblems) log(text ? `Replication delayed (${text})` : 'Replication: all regions are up to date again');
      lastProblems = text;
    } catch (err) {
      log(`Replication failed, will retry: ${(err as Error).message}`);
    }
    if (!stopped) timer = setTimeout(() => { current = run(); }, intervalMs);
  };
  let current = run();

  return async () => {
    stopped = true;
    clearTimeout(timer);
    await current;
  };
}

/** Checksum of the catalogue per region (null = unreachable). Equal values mean identical copies. */
export async function getCatalogueChecksums(): Promise<Record<RegionCode, string | null>> {
  const entries = await Promise.all(allRegionCodes().map(async (region) => [
    region,
    await repl.catalogueChecksum(regionPool(region)).catch((err) => {
      if (isConnectionError(err)) return null;
      throw err;
    }),
  ]));
  return Object.fromEntries(entries);
}
