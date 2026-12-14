// Learning progress, kept on this device only (localStorage). The API has no progress
// endpoint, and tracking locally costs the student zero extra data. Every function is
// safe to call when storage is unavailable (private mode): it simply remembers nothing.
//
// Only call these from effects or event handlers — never during render, because pages
// are pre-rendered at build time where `window` does not exist.

const KEY = "edustream.progress.v1";

export interface CourseProgress {
  completed: string[];
  positions: Record<string, number>;
}

export interface LastVisit {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  courseTitle?: string;
  at: number;
}

interface Store {
  courses: Record<string, CourseProgress>;
  last?: LastVisit;
}

function read(): Store {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Store | null;
    return parsed && typeof parsed === "object" && parsed.courses ? parsed : { courses: {} };
  } catch {
    return { courses: {} };
  }
}

function write(store: Store): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage full or unavailable */
  }
}

function course(store: Store, courseId: string): CourseProgress {
  return (store.courses[courseId] ??= { completed: [], positions: {} });
}

export function getCourseProgress(courseId: string): CourseProgress {
  return read().courses[courseId] ?? { completed: [], positions: {} };
}

export function markCompleted(courseId: string, lessonId: string): void {
  const store = read();
  const entry = course(store, courseId);
  if (!entry.completed.includes(lessonId)) entry.completed.push(lessonId);
  delete entry.positions[lessonId];
  write(store);
}

export function markIncomplete(courseId: string, lessonId: string): void {
  const store = read();
  const entry = course(store, courseId);
  entry.completed = entry.completed.filter((id) => id !== lessonId);
  write(store);
}

/** Remember where playback stopped, so the lesson resumes there next time. */
export function savePosition(courseId: string, lessonId: string, seconds: number): void {
  const store = read();
  const entry = course(store, courseId);
  if (seconds < 5) delete entry.positions[lessonId];
  else entry.positions[lessonId] = Math.floor(seconds);
  write(store);
}

export function getPosition(courseId: string, lessonId: string): number {
  return read().courses[courseId]?.positions[lessonId] ?? 0;
}

export function recordVisit(visit: Omit<LastVisit, "at">): void {
  const store = read();
  store.last = { ...visit, at: Date.now() };
  write(store);
}

export function getLastVisit(): LastVisit | null {
  return read().last ?? null;
}
