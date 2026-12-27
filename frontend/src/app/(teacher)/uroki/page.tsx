"use client";

import { useState, useEffect, type FormEvent } from "react";
import { Plus, Link2, Video, NotebookPen, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clientRequest } from "@/lib/api/client";
import { isApiError, describeApiError } from "@/lib/api/errors";

type Lesson = {
  id: string;
  title: string;
  invitation: string | null;
  created: string;
  ended: boolean;
};

export default function Lessons() {
  const [items, setItems] = useState<Lesson[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  function fail(e: unknown) {
    if (isApiError(e) && e.status === 401) window.location.replace("/login");
    else
      setError(
        isApiError(e) && e.status === 403
          ? "У этой учётной записи нет доступа к кабинету преподавателя."
          : describeApiError(e),
      );
  }
  useEffect(() => {
    clientRequest<Lesson[]>("/lessons", { cache: "no-store" })
      .then(setItems)
      .catch(fail);
  }, []);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title =
      String(new FormData(e.currentTarget).get("title")).trim() ||
      "Индивидуальное занятие";
    setError("");
    setBusy(true);
    try {
      const item = await clientRequest<Lesson>("/lessons", {
        method: "POST",
        body: { title },
      });
      // Caddy serves the Vite room as a separate document with its own media policy.
      window.location.assign(new URL("/urok/" + item.id, window.location.origin).href);
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  }
  async function copy(item: Lesson) {
    const link = window.location.origin + "/urok/" + item.id + "#" + item.invitation;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(item.id);
      setTimeout(() => setCopied(""), 2200);
    } catch {
      window.prompt("Скопируйте ссылку для ученика", link);
    }
  }
  return (
    <>
      <div className="mb-9 flex items-center justify-between gap-2">
        <div>
          <p className="text-accent mb-2 text-sm font-medium">Кабинет преподавателя</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
            Мои занятия
          </h1>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            clientRequest("/auth/logout", { method: "POST" })
              .then(() => window.location.replace("/login"))
              .catch(fail)
          }
        >
          <LogOut size={17} />
          Выйти
        </Button>
      </div>
      {error && (
        <p className="text-danger mb-6" role="alert">
          {error}
        </p>
      )}
      {!items && !error && <p role="status">Загружаем занятия…</p>}
      {items && (
        <>
          <form
            className="border-line bg-surface shadow-card mb-10 grid items-end gap-4 rounded-2xl border p-6 sm:grid-cols-[1fr_auto]"
            onSubmit={create}
          >
            <label className="grid gap-2 text-sm font-medium">
              Название занятия
              <input
                name="title"
                className="bg-canvas border-line-strong h-12 min-w-0 rounded-lg border px-4 text-base"
                placeholder="Например, квадратные уравнения"
                maxLength={120}
              />
            </label>
            <Button disabled={busy}>
              <Plus size={19} />
              Создать занятие
            </Button>
          </form>
          <h2 className="mb-2 text-xl font-semibold">Доски занятий</h2>
          <p className="text-ink-soft mb-6 text-sm">
            Записи хранятся в этом браузере. Для переноса на другое устройство скачайте
            копию доски.
          </p>
          {!items.length && (
            <div className="text-ink-faint border-line rounded-xl border border-dashed p-10 text-center">
              Здесь появятся ваши занятия и ссылки для учеников.
            </div>
          )}
          <ul className="grid gap-3">
            {items.map((item) => (
              <li
                key={item.id}
                className="bg-surface border-line flex flex-wrap items-center gap-4 rounded-xl border p-5"
              >
                <div className="bg-accent-soft text-accent grid size-11 place-items-center rounded-xl">
                  {item.ended ? <NotebookPen /> : <Video />}
                </div>
                <div className="mr-auto min-w-0 flex-1 basis-44">
                  <h3 className="font-semibold wrap-anywhere">{item.title}</h3>
                  <p className="text-ink-faint mt-1 text-sm">
                    {new Date(item.created).toLocaleDateString("ru-RU")} ·{" "}
                    {item.ended ? "Завершено" : "Доступно по приглашению"}
                  </p>
                </div>
                {!item.ended && (
                  <Button variant="ghost" size="sm" onClick={() => copy(item)}>
                    <Link2 size={16} />
                    {copied === item.id ? "Скопировано" : "Ссылка"}
                  </Button>
                )}
                <Button
                  asChild
                  size="sm"
                  variant={item.ended ? "secondary" : "primary"}
                >
                  <a href={"/urok/" + item.id}>
                    {item.ended ? "Открыть доску" : "Войти в урок"}
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
