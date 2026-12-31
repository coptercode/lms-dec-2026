export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
async function request<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong");
  return data as T;
}
export type Row = Record<string, string | number | null>;
export type Dashboard = { role: string; name?: string; school?: string; [key: string]: unknown };
export type Chapter = { id: string; title: string; status: string; has_test: boolean };
export type Question = { id: string; prompt: string; options: { key: string; text: string }[] };
export type Locked = { student_id: string; chapter_id: string; student: string; chapter: string; score: string };
export const api = {
  login: (body: unknown) => request("/api/login", body),
  logout: () => request("/api/logout", {}),
  dashboard: () => request<Dashboard>("/api/dashboard"),
  chapters: () => request<Chapter[]>("/api/chapters"),
  test: (id: string) => request<Question[]>(`/api/test/${id}`),
  submitTest: (id: string, answers: unknown) => request<{ percentage: string; passed: boolean }>(`/api/test/${id}`, { answers }),
  quest: () => request<{ done?: number[]; keys?: number; coins?: number }>("/api/quest"),
  locked: () => request<Locked[]>("/api/locked"),
  override: (body: unknown) => request("/api/override", body),
};
