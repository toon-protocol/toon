// Pure comparison functions for the gate no-regression guard
// (toon-protocol/toon#117, part of toon-protocol/toon-meta#210).
//
// These read the frozen `.sandcastle/gate-baseline.json` (captured by #116)
// as the sole source of truth, never a live/recomputed threshold, so the
// same commit always earns the same verdict (no false FAIL from run-to-run
// noise, no false PASS from a silently-raised ceiling).

export interface GateBaseline {
  gateSpeed: {
    // The GATING figure: the average duration of the single longest job in a
    // run (the run's critical path if runners were always instantly
    // available). See checkSpeedRegression for why the span is not gated.
    averageLongestJobDurationSeconds?: number;
    // INFORMATIONAL ONLY (toon#151): the observed start-to-finish span of a
    // run. It includes runner queue time, so it is recorded for context but
    // never compared against.
    averageTotalRunDurationSeconds: number;
    // DOCUMENTATION (toon#153): the band this metric is gated at, recorded
    // beside the number it was derived from (with a `regressionToleranceRationale`
    // spelling out the derivation). The guard enforces the constant below; a
    // test pins the two in sync so neither can be edited alone.
    regressionTolerance?: number;
    // DOCUMENTATION (toon#173): computeMaxDeviationFraction(sampleRuns'
    // longestJobSeconds), recorded so a test can recompute it from the
    // committed sampleRuns and fail if this drifts out of sync with them --
    // the failure mode that shipped a stale 3x/4x claim in toon#153.
    observedMaxDeviationFraction?: number;
    // Job display names the guard must NOT fold into the baselined figures,
    // declared HERE rather than in a workflow env var so that changing what
    // the ceiling covers is a diff to the frozen baseline and not a quiet
    // edit to ci.yml. See checkRequiredJobsMeasured for why this cannot be
    // used to exclude the gate's real work.
    excludedJobNames?: readonly string[];
    // Job display names that MUST appear in the measurement. Pairs with
    // excludedJobNames: an exclusion that hides gated work makes one of these
    // go missing, and the guard fails instead of measuring a cheaper run than
    // the one that actually executed.
    requiredMeasuredJobNames?: readonly string[];
  };
  gatePerformance: {
    runnerMinutes: {
      averagePerRunSeconds: number;
      // DOCUMENTATION only, as above.
      regressionTolerance?: number;
      // DOCUMENTATION (toon#173), as above.
      observedMaxDeviationFraction?: number;
    };
    dockerImageSize: {
      bytes?: number;
    };
  };
  gateCorrectness: {
    lint: {
      maxWarningsCeiling: number;
    };
  };
  // The individual runs the averages above were computed from (toon#151);
  // used by tests to pin behaviour at the top of observed normal variance
  // without hand-copying numbers that could drift from gate-baseline.json.
  sampleRuns?: ReadonlyArray<{
    longestJobSeconds: number;
    sumRunnerSeconds: number;
    // The span/queue pair recorded per run (toon#154), declared here so the
    // parallelism tests can replay each committed sample without casting
    // their way back to fields the type had omitted.
    totalRunSpanSeconds: number;
    queueSeconds: number;
    // toon#173: which trigger produced this run. gate-regression-guard gates
    // pull_request runs too, not just push-to-main (ci.yml:135-137 -- the
    // guard job has no event filter of its own, and the workflow triggers on
    // both events), so the sample set is no longer push-only -- recorded so
    // that is legible from the data instead of asserted in prose.
    event?: string;
  }>;
}

export interface GuardResult {
  pass: boolean;
  reason: string;
}

// Each tolerance is a band around a frozen baseline average, sized from that
// metric's OWN run-to-run spread across gate-baseline.json's sampleRuns: wide
// enough that normal variance can never false-FAIL, tight enough that a real
// compute regression still goes red. gate-baseline.json records each band
// beside the number it was derived from, under `regressionTolerance` /
// `regressionToleranceRationale`.

// 50% was sized for the span-era gateSpeed metric, which absorbed runner queue
// depth and could legitimately swing tens of seconds run-to-run (the toon#150
// incident: a 402.0s span measured against 147.0s of actual compute). toon#151
// replaced that metric with a job duration but deliberately left this number
// untouched: the false FAIL it fixed came from measuring the wrong quantity,
// and widening a tolerance until it stops firing would have traded a false FAIL
// for a false PASS. toon#153 ratcheted the two job-duration metrics below and
// left 50% here, where it still fits: dockerImageSize is an unrelated and
// still-unmeasured quantity, with no sample spread yet to ratchet against.
export const IMAGE_SIZE_REGRESSION_TOLERANCE = 0.5;

// toon#153: averageLongestJobDurationSeconds is a job duration, not a
// queue-inflated span, so it is far steadier than the metric 50% was sized
// for. toon#173: the actual spread-to-tolerance ratio is COMPUTED from the
// committed sampleRuns, not hand-copied into this comment where it could
// silently drift out of sync with them (as it did in toon#153, whose "3x"/
// "4x" claim had gone stale by the time this fix landed) -- see
// gate-baseline.json's gateSpeed.regressionToleranceRationale for the current
// numbers and gate-guard.test.ts's "regressionToleranceRationale is
// falsifiable" block for the check that recomputes it every run.
export const SPEED_REGRESSION_TOLERANCE = 0.2;

// toon#153: runner-seconds' observed spread is steadier than the longest-job
// figure's, so it earns the tighter of the two bands. toon#173: see
// SPEED_REGRESSION_TOLERANCE's comment above -- same falsifiability fix,
// same reason the ratio itself isn't restated here.
export const PERFORMANCE_REGRESSION_TOLERANCE = 0.15;

// toon#173: the max fractional deviation of any sample from the mean of all
// samples -- the "observed spread" that regressionToleranceRationale strings
// describe in prose. Computed from data so the claim can be checked against
// gate-baseline.json's sampleRuns instead of trusted as an assertion, which is
// how toon#153's rationale went stale (recorded a real 2026-08-05 ratio, then
// kept asserting it after the underlying sampleRuns no longer supported it).
export function computeMaxDeviationFraction(samples: readonly number[]): number {
  if (samples.length === 0) {
    throw new Error('computeMaxDeviationFraction requires at least one sample');
  }
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return Math.max(...samples.map((value) => Math.abs(value - mean) / mean));
}

const MAX_WARNINGS_PATTERN = /--max-warnings[= ](\d+)/;

export function checkLintCeiling(lintScript: string, baseline: GateBaseline): GuardResult {
  const match = MAX_WARNINGS_PATTERN.exec(lintScript);
  if (!match) {
    return {
      pass: false,
      reason: `lint script "${lintScript}" has no --max-warnings ceiling to compare against the frozen baseline`,
    };
  }

  const ceiling = Number(match[1]);
  const frozen = baseline.gateCorrectness.lint.maxWarningsCeiling;
  if (ceiling > frozen) {
    return {
      pass: false,
      reason: `lint --max-warnings ceiling ${ceiling} exceeds the frozen baseline ceiling ${frozen} — raise it only via a new gate-baseline.json capture, not silently`,
    };
  }

  return {
    pass: true,
    reason: `lint --max-warnings ceiling ${ceiling} <= frozen baseline ceiling ${frozen}`,
  };
}

export interface CiJobTiming {
  name: string;
  started_at: string;
  completed_at: string;
  // Present on the GitHub jobs API; absent in hand-written fixtures.
  created_at?: string;
  run_attempt?: number;
}

export interface JobDurations {
  byName: Record<string, number>;
  // GATING: the longest single job. With no queueing this IS the run's
  // wall-clock (ci.yml's measured jobs run in parallel), and it is immune to
  // how busy the shared runner pool happens to be. That parallelism is an
  // assumption, not something this figure alone can see -- checkParallelismAssumption
  // (toon#154) checks it using the other figures on this type.
  longestJobSeconds: number;
  // GATING: total compute across the run.
  sumRunnerSeconds: number;
  // INFORMATIONAL: max(completed) - min(started). Absorbs the gaps between
  // jobs that are waiting for a free runner, so it is reported but not gated.
  totalWallClockSeconds: number;
  // INFORMATIONAL: summed per-job queue time (started_at - created_at), i.e.
  // how much of the span was GitHub scheduling rather than this repo's work.
  // Undefined when the fixture/response carries no `created_at`.
  totalQueueSeconds?: number;
  // GATING (toon#154): max(created_at) - min(created_at) across the measured
  // jobs. GitHub creates every independent job of an attempt at the same
  // moment and only delays creating a job that is waiting on `needs:` --
  // runner queueing delays a job's START, never its creation -- so this skew
  // is a queue-proof signal that the job DAG serialised the gated jobs.
  // Undefined when no measured job carries `created_at`.
  maxCreationSkewSeconds?: number;
}

// A job that has not finished yet (notably the guard's own job, which is still
// running when it reads the API) has no duration to measure.
export function hasCompletedTimings(job: {
  started_at: string | null;
  completed_at: string | null;
}): boolean {
  return job.started_at !== null && job.completed_at !== null;
}

export interface JobSelection {
  // Display names to drop — in practice the guard's own job, so the guard
  // never measures itself.
  excludeNames?: readonly string[];
  // Keep only jobs stamped with this run attempt, so a re-run measures the
  // attempt that is actually executing (toon#151).
  attempt?: number;
}

export function selectMeasurableJobs<
  T extends { name: string; started_at: string | null; completed_at: string | null; run_attempt?: number },
>(jobs: readonly T[], selection: JobSelection = {}): T[] {
  const excluded = new Set(selection.excludeNames ?? []);
  return jobs.filter((job) => {
    if (!hasCompletedTimings(job)) return false;
    if (excluded.has(job.name)) return false;
    if (
      selection.attempt !== undefined &&
      job.run_attempt !== undefined &&
      job.run_attempt !== selection.attempt
    ) {
      return false;
    }
    return true;
  });
}

export function computeJobDurationsSeconds(jobs: CiJobTiming[]): JobDurations {
  const byName: Record<string, number> = {};
  let earliestStart: number | undefined;
  let latestCompletion: number | undefined;
  let sumRunnerSeconds = 0;
  let longestJobSeconds = 0;
  let totalQueueSeconds: number | undefined;
  let earliestCreated: number | undefined;
  let latestCreated: number | undefined;

  for (const job of jobs) {
    const startedMs = new Date(job.started_at).getTime();
    const completedMs = new Date(job.completed_at).getTime();
    const durationSeconds = (completedMs - startedMs) / 1000;

    byName[job.name] = durationSeconds;
    sumRunnerSeconds += durationSeconds;
    if (durationSeconds > longestJobSeconds) {
      longestJobSeconds = durationSeconds;
    }

    if (job.created_at !== undefined) {
      const createdMs = new Date(job.created_at).getTime();
      // A job carried over from an earlier attempt keeps its original
      // start/finish but gets the NEW attempt's created_at, which makes this
      // negative. Clamp at zero: it is a display figure, not a gate.
      const queueSeconds = Math.max(0, (startedMs - createdMs) / 1000);
      totalQueueSeconds = (totalQueueSeconds ?? 0) + queueSeconds;
      if (earliestCreated === undefined || createdMs < earliestCreated) {
        earliestCreated = createdMs;
      }
      if (latestCreated === undefined || createdMs > latestCreated) {
        latestCreated = createdMs;
      }
    }

    if (earliestStart === undefined || startedMs < earliestStart) {
      earliestStart = startedMs;
    }
    if (latestCompletion === undefined || completedMs > latestCompletion) {
      latestCompletion = completedMs;
    }
  }

  const totalWallClockSeconds =
    earliestStart !== undefined && latestCompletion !== undefined
      ? (latestCompletion - earliestStart) / 1000
      : 0;

  const maxCreationSkewSeconds =
    earliestCreated !== undefined && latestCreated !== undefined
      ? (latestCreated - earliestCreated) / 1000
      : undefined;

  return {
    byName,
    longestJobSeconds,
    sumRunnerSeconds,
    totalWallClockSeconds,
    totalQueueSeconds,
    maxCreationSkewSeconds,
  };
}

// The set of job names the guard drops from the measurement: the baseline's
// frozen `excludedJobNames`, plus the guard's own job (passed in from the
// workflow, since only the workflow knows what it called itself).
//
// Exclusions exist because not every job in a ci.yml run is part of the WORK
// the frozen figures were captured on -- the guard's own observing job never
// was, and neither is a conditional deep-integration proof that runs on a
// minority of PRs and carries its own wall-clock cap. What they must never
// become is a way to move real gate work out of the ceiling, which is what
// checkRequiredJobsMeasured checks.
export function resolveExcludedJobNames(baseline: GateBaseline, selfJobName?: string): string[] {
  const excluded = new Set<string>(baseline.gateSpeed.excludedJobNames ?? []);
  if (selfJobName !== undefined && selfJobName !== '') {
    excluded.add(selfJobName);
  }
  return [...excluded];
}

// The other half of exclusion safety. checkMeasurementCoverage below catches
// "nothing was measured"; this catches the subtler "the expensive things were
// measured yesterday and are not being measured today" -- an exclusion list
// that grew a gated job, a job renamed out from under the baseline, or a job
// that stopped running at all. Any of those would let the run report a
// cheaper, easier measurement than the one that actually executed.
export function checkRequiredJobsMeasured(
  measuredJobNames: readonly string[],
  baseline: GateBaseline,
): GuardResult {
  const required = baseline.gateSpeed.requiredMeasuredJobNames;

  // Same stance as checkSpeedRegression's missing-figure branch: a baseline
  // without the list is a mis-capture, not a licence to skip the check.
  if (required === undefined || required.length === 0) {
    return {
      pass: false,
      reason:
        'gate-baseline.json has no gateSpeed.requiredMeasuredJobNames — without it an exclusion could drop a gated job out of the measured set unnoticed',
    };
  }

  const measured = new Set(measuredJobNames);
  const missing = required.filter((name) => !measured.has(name));

  if (missing.length > 0) {
    return {
      pass: false,
      reason: `the baselined job(s) [${missing.join(', ')}] were not measured (measured: [${measuredJobNames.join(', ')}]) — the frozen figures cover those jobs, so a run that excludes, renames or skips one of them is not comparable against them. Either restore the job or recapture the baseline (see its \`method\` field).`,
    };
  }

  return {
    pass: true,
    reason: `every baselined job was measured: [${required.join(', ')}]`,
  };
}

// Zero measured jobs makes every duration 0, which would sail under every
// threshold. A filter that matched nothing is a broken guard, not a fast run,
// so it fails rather than silently passing.
export function checkMeasurementCoverage(measuredJobCount: number): GuardResult {
  if (measuredJobCount === 0) {
    return {
      pass: false,
      reason:
        'no completed jobs to measure — the jobs API response was empty or every job was filtered out; the guard cannot vouch for this run',
    };
  }

  return { pass: true, reason: `measured ${measuredJobCount} completed job(s)` };
}

// toon#151: this used to compare the run's wall-clock SPAN
// (max(completed) - min(started)) against the baseline. The span includes the
// time jobs spend queued for a free runner, which is a property of how busy
// the org's CI is at that moment, not of the commit under test. It produced
// hard false FAILs -- e.g. toon#150 measured a 402.0s span whose actual
// compute was 147.0s summed / 93.0s longest job, both comfortably inside
// baseline. What is gated now is the longest single job: with a free runner
// pool that IS the run's wall-clock, because ci.yml's measured jobs run in
// parallel, and it cannot be inflated by queue depth. A change that genuinely
// makes the gate slower makes some job slower, and is still caught.
// A measurement or baseline that is not a positive finite number cannot be
// compared against a ceiling: every `>` against NaN is false, so a NaN
// actual (an unparseable job timestamp makes sumRunnerSeconds NaN) used to
// sail through all three regression checks as a PASS. Same stance as the
// missing-figure branches: a broken measurement fails loudly, it never
// vouches for the run.
function unmeasurable(what: string, actual: number, baseline: number): GuardResult | null {
  if (!Number.isFinite(actual) || actual < 0) {
    return {
      pass: false,
      reason: `${what} measurement ${actual} is not a finite, non-negative number — the guard cannot vouch for this run`,
    };
  }
  if (!Number.isFinite(baseline) || baseline <= 0) {
    return {
      pass: false,
      reason: `${what} baseline ${baseline} is not a positive finite number — recapture the baseline (see its \`method\` field) rather than leaving the guard unthresholded`,
    };
  }
  return null;
}

export function checkSpeedRegression(
  actualLongestJobSeconds: number,
  baseline: GateBaseline,
  tolerance: number = SPEED_REGRESSION_TOLERANCE,
): GuardResult {
  const baselineSeconds = baseline.gateSpeed.averageLongestJobDurationSeconds;

  // Fail loudly rather than silently passing: a baseline file without the
  // gating figure is a mis-capture, not a licence to skip the check.
  if (baselineSeconds === undefined) {
    return {
      pass: false,
      reason:
        'gate-baseline.json has no gateSpeed.averageLongestJobDurationSeconds — recapture the baseline (see its `method` field) rather than leaving the speed guard unthresholded',
    };
  }

  const broken = unmeasurable('gate speed', actualLongestJobSeconds, baselineSeconds);
  if (broken) return broken;

  const allowedSeconds = baselineSeconds * (1 + tolerance);

  if (actualLongestJobSeconds > allowedSeconds) {
    return {
      pass: false,
      reason: `gate speed regressed: longest job ${actualLongestJobSeconds.toFixed(1)}s exceeds the frozen baseline ${baselineSeconds}s + ${tolerance * 100}% tolerance (${allowedSeconds.toFixed(1)}s). This measures job execution only, never runner queue time, so re-running will reproduce it — use "Re-run all jobs" to re-measure.`,
    };
  }

  return {
    pass: true,
    reason: `gate speed OK: longest job ${actualLongestJobSeconds.toFixed(1)}s within baseline ${baselineSeconds}s + ${tolerance * 100}% tolerance (${allowedSeconds.toFixed(1)}s)`,
  };
}

// toon#154: checkSpeedRegression's validity rests on an assumption it cannot
// see -- that ci.yml's gated jobs stay mutually independent, so the longest
// of them really is the run's critical path. The jobs API has no `needs:`
// field, so this infers the DAG from timings already computed for the other
// checks rather than parsing the workflow YAML (option 2 of toon#154's three,
// chosen over parsing ci.yml for `needs:` -- more precise but couples the
// guard to the workflow file for a check the timings already support -- and
// over leaving the assumption as a comment only, which stays silent exactly
// when it matters).
//
// The discriminator is job CREATION time, not the span. GitHub creates every
// independent job of an attempt at the same instant and only withholds a job
// that is waiting on `needs:` -- a `needs:`-gated job is created when its
// dependency finishes. Runner queueing is the opposite shape: the job is
// created on time and STARTS late. So creation skew across the measured jobs
// separates the two causes exactly where a span heuristic cannot:
//
// - Serialised via `needs:`: the dependent job's created_at lags the others
//   by roughly its dependency's duration (tens of seconds at minimum -- the
//   shortest gated job in gate-baseline.json runs ~49s). FAIL, regardless of
//   how busy the runner pool is.
// - Queue-saturated parallel run (toon#150/toon#151): all jobs created
//   together, skew ~0s, however late they start. PASS -- the false FAIL #151
//   removed cannot recur here because queue depth never moves created_at.
//
// An earlier revision of this check compared the span against the longest
// job with a 10% slack, evaluated only when SUMMED queue time was under 30s.
// That left a reachable false-FAIL band: a genuinely parallel run whose
// longest job waited 12-30s for a runner widens the span past the slack while
// staying under the queue threshold, so the check blamed a `needs:` that did
// not exist (observed shape: longest job queued 20s -> span 132s vs 125.4s
// allowed, 22s summed queue). Creation skew has no such band, which is what
// lets this stay a hard gate instead of a documented assumption (issue #154
// required option 2 to be queue-proof or to fall back to option 1).
//
// Independent jobs of one attempt are created within ~1-2s of each other
// (jitter of the workflow parser fanning out), while a real `needs:` edge
// between measured jobs delays creation by its dependency's full runtime.
// 15s sits comfortably above the former and far below the latter.
export const PARALLELISM_CREATION_SKEW_TOLERANCE_SECONDS = 15;

export function checkParallelismAssumption(durations: JobDurations): GuardResult {
  const { longestJobSeconds, totalWallClockSeconds, maxCreationSkewSeconds } = durations;

  if (maxCreationSkewSeconds === undefined) {
    return {
      pass: true,
      reason:
        'parallelism check skipped -- no created_at data to measure job-creation skew (a `needs:`-gated job is created late; a queued job is created on time)',
    };
  }

  if (maxCreationSkewSeconds > PARALLELISM_CREATION_SKEW_TOLERANCE_SECONDS) {
    return {
      pass: false,
      reason: `gated jobs no longer appear to run in parallel: a measured job was created ${maxCreationSkewSeconds.toFixed(1)}s after the earliest (tolerance ${PARALLELISM_CREATION_SKEW_TOLERANCE_SECONDS}s) -- GitHub only delays creating a job that waits on \`needs:\`; runner queueing delays starts, never creation. Check whether a \`needs:\` was added between ci.yml's gated jobs, which would make checkSpeedRegression blind to the slowdown (run span ${totalWallClockSeconds.toFixed(1)}s vs longest job ${longestJobSeconds.toFixed(1)}s) (toon#154)`,
    };
  }

  return {
    pass: true,
    reason: `gated jobs ran in parallel: job-creation skew ${maxCreationSkewSeconds.toFixed(1)}s within ${PARALLELISM_CREATION_SKEW_TOLERANCE_SECONDS}s tolerance (run span ${totalWallClockSeconds.toFixed(1)}s, longest job ${longestJobSeconds.toFixed(1)}s)`,
  };
}

export function checkPerformanceRegression(
  actualSumRunnerSeconds: number,
  baseline: GateBaseline,
  tolerance: number = PERFORMANCE_REGRESSION_TOLERANCE,
): GuardResult {
  const baselineSeconds = baseline.gatePerformance.runnerMinutes.averagePerRunSeconds;
  const broken = unmeasurable('gate performance', actualSumRunnerSeconds, baselineSeconds);
  if (broken) return broken;

  const allowedSeconds = baselineSeconds * (1 + tolerance);

  if (actualSumRunnerSeconds > allowedSeconds) {
    return {
      pass: false,
      reason: `gate performance regressed: runner-seconds ${actualSumRunnerSeconds.toFixed(1)}s exceeds the frozen baseline ${baselineSeconds}s + ${tolerance * 100}% tolerance (${allowedSeconds.toFixed(1)}s)`,
    };
  }

  return {
    pass: true,
    reason: `gate performance OK: runner-seconds ${actualSumRunnerSeconds.toFixed(1)}s within baseline ${baselineSeconds}s + ${tolerance * 100}% tolerance (${allowedSeconds.toFixed(1)}s)`,
  };
}

export function checkImageSizeRegression(
  actualBytes: number,
  baseline: GateBaseline,
  tolerance: number = IMAGE_SIZE_REGRESSION_TOLERANCE,
): GuardResult {
  const baselineBytes = baseline.gatePerformance.dockerImageSize.bytes;

  if (baselineBytes === undefined) {
    return {
      pass: true,
      reason: 'baseline dockerImageSize.bytes not yet measured — guard is a no-op until a real agent-image.yml run fills it in',
    };
  }

  const broken = unmeasurable('agent image size', actualBytes, baselineBytes);
  if (broken) return broken;

  const allowedBytes = baselineBytes * (1 + tolerance);
  if (actualBytes > allowedBytes) {
    return {
      pass: false,
      reason: `gate performance regressed: agent image size ${actualBytes} bytes exceeds the frozen baseline ${baselineBytes} bytes + ${tolerance * 100}% tolerance (${allowedBytes.toFixed(0)} bytes)`,
    };
  }

  return {
    pass: true,
    reason: `gate performance OK: agent image size ${actualBytes} bytes within baseline ${baselineBytes} bytes + ${tolerance * 100}% tolerance (${allowedBytes.toFixed(0)} bytes)`,
  };
}
