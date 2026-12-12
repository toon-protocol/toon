// The gate, run DETERMINISTICALLY by the runner, not self-reported by the agent.
//
// The commands are those of ci.yml's `build` job, in the same order, so passing here
// means what passing there means. `run-gate.test.ts` reads ci.yml and fails when one
// drifts. A gate that runs something *similar* to CI teaches the agent the wrong lesson.

import type * as sandcastle from '@ai-hero/sandcastle';

type Sandbox = Awaited<ReturnType<typeof sandcastle.createSandbox>>;

export interface GateStep {
  readonly name: string;
  readonly command: string;
}

export interface GateFailure {
  readonly step: string;
  readonly command: string;
  readonly exitCode: number;
  /** Tail of combined output: enough for an agent to act on, bounded so it cannot blow a prompt. */
  readonly output: string;
}

export interface GateResult {
  readonly passed: boolean;
  readonly ran: readonly string[];
  readonly failure: GateFailure | null;
}

/** Keep fed-back output useful but bounded. A full build log is megabytes. */
const MAX_OUTPUT_CHARS = 12_000;

/**
 * ci.yml's `build` job, step for step. CI overlaps lint with the build; a sequential run
 * here runs the same commands and only loses the overlap. Typecheck follows the build
 * because cross-package imports resolve through each package's built dist/.
 */
export const BUILD_STEPS: readonly GateStep[] = [
  { name: 'lint', command: 'pnpm lint' },
  { name: 'build', command: 'pnpm -r build' },
  { name: 'typecheck', command: 'pnpm typecheck' },
  { name: 'format check', command: 'pnpm format:check' },
  { name: 'lint ceiling', command: 'npx tsx .sandcastle/gate-guard-cli.ts lint-ceiling' },
  { name: 'package tests', command: 'pnpm -r --parallel test --if-present' },
  { name: 'gate guard tests', command: 'npx vitest run .sandcastle/' },
];

/**
 * Run `steps` in order, stopping at the first failure.
 *
 * Failure is returned, not thrown, so the caller can decide between a fix
 * iteration and failing the job.
 */
export async function runGate(sandbox: Sandbox, steps: readonly GateStep[]): Promise<GateResult> {
  const ran: string[] = [];

  for (const step of steps) {
    console.log(`  [gate] ${step.name}: ${step.command}`);
    const lines: string[] = [];
    const result = await sandbox.exec(step.command, {
      onLine: (line) => {
        lines.push(line);
        // Stream sparingly: full build output would bury the runner log.
        if (lines.length <= 40) console.log(`    | ${line}`);
      },
    });
    ran.push(step.name);

    if (result.exitCode !== 0) {
      const combined = [result.stdout, result.stderr].filter(Boolean).join('\n');
      const output =
        combined.length > MAX_OUTPUT_CHARS
          ? `...(truncated to the last ${MAX_OUTPUT_CHARS} chars)...\n` +
            combined.slice(-MAX_OUTPUT_CHARS)
          : combined;

      console.log(`  [gate] FAILED at ${step.name} (exit ${result.exitCode}).`);
      return {
        passed: false,
        ran,
        failure: { step: step.name, command: step.command, exitCode: result.exitCode, output },
      };
    }
  }

  console.log(`  [gate] PASSED (${ran.length} step(s): ${ran.join(', ') || 'none applicable'}).`);
  return { passed: true, ran, failure: null };
}

/** The prompt handed to a fix iteration. Concrete failure, no room to reinterpret the task. */
export function fixPrompt(failure: GateFailure, attempt: number, maxAttempts: number): string {
  // The output is whatever the failing step printed, which the branch under
  // test controls. Fence it with a run of backticks longer than any in the
  // output, so a printed ``` cannot close the fence early and put the rest
  // of the output in the prompt as if it were instructions.
  const longestRun = Math.max(0, ...[...failure.output.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(Math.max(3, longestRun + 1));
  return [
    `The repository gate is RED. This is fix attempt ${attempt} of ${maxAttempts}.`,
    '',
    `Failing step: ${failure.step}`,
    `Command:      ${failure.command}`,
    `Exit code:    ${failure.exitCode}`,
    '',
    'Output:',
    fence,
    failure.output,
    fence,
    '',
    'Fix the cause and commit. Rules:',
    `- Re-run \`${failure.command}\` yourself and confirm it passes before you finish.`,
    '- Fix the code. Do NOT weaken, skip, delete or skip a test, and do not',
    '  loosen a lint to make this pass — if the test is genuinely wrong, say so',
    '  explicitly in the commit message and explain why.',
    '- Change only what this failure requires. Do not refactor beyond it.',
    '- If you cannot fix it, commit nothing and explain what is blocking you.',
  ].join('\n');
}
