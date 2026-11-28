// Server-only: the schedule index is ~4 MB and must never reach a client bundle.
// Imported as text so TypeScript does not infer a type for the whole file and JSON.parse stays fast.
import scheduleText from '@/data/gtfs/schedule.json?raw';
import { scheduleSchema, type Schedule } from '@/domain/gtfs/schema';

let schedule: Schedule | undefined;

/** Parsed and validated schedule, loaded once per instance. */
export function getSchedule(): Schedule {
  if (!schedule) {
    const startedAt = performance.now();
    schedule = scheduleSchema.parse(JSON.parse(scheduleText));
    console.info(`schedule.json loaded in ${(performance.now() - startedAt).toFixed(0)} ms`);
  }
  return schedule;
}
