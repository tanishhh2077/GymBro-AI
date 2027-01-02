import { run, type Job } from './jobs';

// One at a time and in order: a lift needs its figure and joints opened first.
let line: Promise<void> = Promise.resolve();
addEventListener('message', ({ data: { id, job } }: MessageEvent<{ id: number; job: Job }>) => {
  line = line.then(async () => {
    try { postMessage({ id, result: await run(job) }); } catch (error) { postMessage({ id, problem: String(error) }); }
  });
});
