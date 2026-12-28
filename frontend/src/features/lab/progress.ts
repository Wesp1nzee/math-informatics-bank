import type { Id } from "./registry";
export const total = 10;
const key = (id: Id) => "mimir.lab.v1." + id;
export function completed(id: Id): number[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key(id)) || "[]");
    return Array.isArray(values)
      ? Array.from(
          new Set(values.filter((i) => Number.isInteger(i) && i >= 0 && i < total)),
        )
      : [];
  } catch {
    return [];
  }
}
export function save(id: Id, done: number[]) {
  try {
    localStorage.setItem(key(id), JSON.stringify(done));
    return true;
  } catch {
    return false;
  }
}
