import { AsyncLocalStorage } from "node:async_hooks"

/** How long one step of a pipe took. */
export type StepTrace = {
    identifier: string
    startedAfter: number  // milliseconds since the trace began
    milliseconds: number
    found: number         // how many anchors it gave
    pipe?: string         // the name of the pipe of a "merge" that it is in
    steps?: StepTrace[]   // the steps it ran itself, e.g. those of a "merge"
}

type Scope = { began: number, steps: StepTrace[], pipe?: string }

/** Follows the calls, so that steps that run side by side are each told apart without passing anything along. */
const current = new AsyncLocalStorage<Scope>()

/** Runs something, and tells how long each step of the pipes in it took. */
export async function traced<T>(run: () => Promise<T>): Promise<{ result: T, steps: StepTrace[] }> {
    const scope: Scope = { began: performance.now(), steps: [] }
    const result = await current.run(scope, run)
    return { result, steps: scope.steps }
}

/** For Pipe: measures one step, when someone asked for it with traced(). */
export async function traceStep<T extends unknown[]>(identifier: string, run: () => Promise<T>): Promise<T> {
    const scope = current.getStore()
    if (!scope) {
        return run()
    }
    const started = performance.now()
    const inner: Scope = { began: scope.began, steps: [] }
    const trace: StepTrace = {
        identifier, startedAfter: round(started - scope.began), milliseconds: 0, found: 0,
        ...(scope.pipe === undefined ? {} : { pipe: scope.pipe }),
    }
    scope.steps.push(trace) // now, so that they are in the order in which they started
    const found = await current.run(inner, run)
    trace.milliseconds = round(performance.now() - started)
    trace.found = found.length
    if (inner.steps.length > 0) {
        trace.steps = inner.steps
    }
    return found
}

/** For "merge": the steps that run in here belong to the pipe of this name. */
export function traceInPipe<T>(pipe: string, run: () => Promise<T>): Promise<T> {
    const scope = current.getStore()
    return scope ? current.run({ ...scope, pipe }, run) : run() // the same list of steps, so they are recorded together
}

function round(milliseconds: number): number {
    return Math.round(milliseconds * 10) / 10
}
