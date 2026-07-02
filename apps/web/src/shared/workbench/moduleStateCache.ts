export type WorkbenchTaskLike = {
  id?: string;
  status?: string;
  progress?: number;
};

export function readModuleState<T extends Record<string, unknown>>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    return { ...fallback, ...parsed };
  } catch {
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
    return fallback;
  }
}

export function writeModuleState<T>(key: string, state: T) {
  if (typeof window === "undefined") return;
  try {
    const payload = JSON.stringify(state);
    window.localStorage.setItem(key, payload);
    window.sessionStorage.setItem(key, payload);
  } catch {
    // Cache restore must never block generation.
  }
}

export function clearModuleState(key: string) {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(key);
  window.sessionStorage.removeItem(key);
}

export function isActiveWorkbenchTaskStatus(status?: string) {
  return status === "pending" || status === "running" || status === "retrying";
}

export function buildActiveTaskSignature(tasks: WorkbenchTaskLike[] = []) {
  return tasks
    .filter((task) => isActiveWorkbenchTaskStatus(task.status))
    .map((task) => `${task.id || "task"}:${task.status || "unknown"}:${task.progress ?? 0}`)
    .join("|");
}
