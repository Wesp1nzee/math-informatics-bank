"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { Button, ButtonArrow } from "@/components/ui/button";
import { clientRequest } from "@/lib/api/client";
import { isApiError, describeApiError } from "@/lib/api/errors";

export default function Login() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const me = await clientRequest<{ role: string }>("/auth/login", {
        method: "POST",
        body,
      });
      if (me.role === "student") {
        await clientRequest("/auth/logout", { method: "POST" });
        setError(
          "Для создания уроков нужен аккаунт преподавателя. Ученики входят по приглашению.",
        );
      } else {
        window.location.replace("/uroki");
      }
    } catch (e) {
      setError(
        isApiError(e) && e.status === 401
          ? "Проверьте почту и пароль."
          : isApiError(e) && e.status === 429
            ? "Слишком много попыток. Попробуйте позже."
            : describeApiError(e),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid items-center gap-12 md:grid-cols-2">
      <div className="hidden md:block">
        <p className="eyebrow">Онлайн-занятия</p>
        <div className="heading-2">
          Кабинет <span className="text-accent">преподавателя</span>
        </div>
        <Image
          src="/mimir/signal.webp"
          alt=""
          width={275}
          height={322}
          className="mx-auto mt-8"
        />
      </div>
      <form
        onSubmit={submit}
        className="bg-surface border-line shadow-card mx-auto grid w-full max-w-md gap-5 rounded-[30px] border p-7 sm:p-10"
      >
        <div>
          <p className="eyebrow">mimir meet</p>
          <h1 className="heading-3">
            Вход<span className="md:hidden"> для преподавателя</span>
          </h1>
        </div>
        <label className="grid gap-2 text-sm font-medium">
          Электронная почта
          <input
            className="border-line-strong bg-canvas rounded-lg border p-3"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Пароль
          <input
            className="border-line-strong bg-canvas rounded-lg border p-3"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p className="text-danger" role="alert">
            {error}
          </p>
        )}
        <Button disabled={busy}>
          {busy ? "Входим…" : "Войти"}
          <ButtonArrow />
        </Button>
        <p className="text-ink-faint text-sm">
          Если вы ученик, откройте ссылку от преподавателя. Вход в аккаунт не нужен.
        </p>
      </form>
    </div>
  );
}
