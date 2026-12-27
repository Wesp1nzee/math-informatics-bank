export const root = document.getElementById("root")!;
export const doc = root.ownerDocument;
export const win = doc.defaultView!;
export const id = win.location.pathname.split("/")[2];
export const endpoint = `/api/v1/lessons/${id}`;

export type Lesson = {
  role: "teacher" | "student" | "waiting" | "visitor" | "ended";
  owner?: string;
  title?: string;
  name?: string;
  invitation?: string;
  ended?: boolean;
};

export async function request<T>(url: string, data?: unknown): Promise<T> {
  const res = await win.fetch(url, {
    method: data ? "POST" : "GET",
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
  });
  const result = res.status === 204 ? undefined : await res.json();
  if (!res.ok) {
    throw new Error(
      result?.error?.message || "Не удалось подключиться к занятию.",
    );
  }
  return result;
}
