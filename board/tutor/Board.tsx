import { useRef, useState, useEffect } from "react";
import {
  BookOpen,
  FileUp,
  Images,
  PenLine,
  Plus,
  Download,
  PanelRight,
  Archive,
} from "lucide-react";
import { Excalidraw } from "@excalidraw/excalidraw";

import type { ExcalidrawProps } from "@excalidraw/excalidraw/types";

import { Backup } from "./Backup";
import { autosave } from "./storage";

import { doc, root } from "./room";
import { Tasks } from "./Tasks";
import { Import } from "./Import";
import { Export } from "./Export";
import { Sheets } from "./Sheets";
import { Navigation, usePages } from "./Navigation";

import "./style.css";

import type { BoardData } from "./storage";

import type { Editor } from "./model";

export function Board({
  visible,
  initial,
  onReady,
  pointer,
  dark,
}: {
  visible: boolean;
  initial: BoardData;
  onReady: (api: Editor) => void;
  pointer: ExcalidrawProps["onPointerUpdate"];
  dark: boolean;
}) {
  const [api, init] = useState<Editor>();
  const [status, notify] = useState("Открытие…");
  const saving = useRef<ReturnType<typeof autosave> | null>(null);
  useEffect(() => {
    if (!api) {
      return;
    }
    const session = autosave(api, initial, doc, notify);
    saving.current = session;
    return session.stop;
  }, [api, initial]);
  const nav = usePages(api);
  const [modal, open] = useState("");
  const sheet = (
    <button title="Новый лист" onClick={() => open("sheet")}>
      <Plus />
      <span>Новый лист</span>
    </button>
  );
  const [jobs, queue] = useState<{ file: File; x: number; y: number }[]>([]);
  useEffect(() => {
    if (api && !modal && !jobs.length) {
      root
        .querySelector<HTMLElement>(".excalidraw")
        ?.focus({ preventScroll: true });
    }
  }, [api, modal, jobs.length]);
  const [empty, setEmpty] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const pick = () => input.current?.click();
  const enqueue = (files: File[], x: number, y: number) =>
    queue((list) => [...list, ...files.map((file) => ({ file, x, y }))]);
  return (
    <>
      <header className="tb tb-bar">
        <button
          className="bank-switch"
          title="Банк задач"
          onClick={() => open("tasks")}
        >
          <BookOpen />
          <span>Банк задач</span>
        </button>
        <button
          title={status}
          className={`tb-status ${
            status === "Сохранено"
              ? "ok"
              : status === "Сохранение…"
              ? ""
              : "bad"
          }`}
          onClick={() => saving.current?.flush()}
        >
          {status}
        </button>
        <div className="tb-actions">
          <button onClick={pick} title="Импорт PDF">
            <FileUp />
            <span>Импорт PDF</span>
          </button>
          {sheet}
          <button
            title="Страницы"
            aria-pressed={nav.active}
            onClick={() => api?.toggleSidebar({ name: "pages" })}
          >
            <PanelRight />
            <span>Страницы {nav.pages.length || ""}</span>
          </button>
          <button onClick={() => open("backup")} title="Резервная копия">
            <Archive />
            <span>Копия</span>
          </button>
          <button
            className="primary"
            title="Экспорт PDF"
            onClick={() => open("export")}
          >
            <Download />
            <span>Экспорт PDF</span>
          </button>
        </div>
        <input
          ref={input}
          hidden
          type="file"
          accept=".pdf,application/pdf"
          multiple
          onChange={(e) => {
            if (!api) {
              return;
            }
            const s = api.getAppState();
            enqueue(
              Array.from(e.target.files || []),
              s.width / (2 * s.zoom.value) - s.scrollX,
              s.height / (2 * s.zoom.value) - s.scrollY,
            );
            e.target.value = "";
          }}
        />
      </header>
      <main>
        <Excalidraw
          autoFocus
          aiEnabled={false}
          validateEmbeddable={false}
          handleKeyboardGlobally={visible}
          langCode="ru-RU"
          onInitialize={(editor) => {
            init(editor);
            onReady(editor);
          }}
          theme={dark ? "dark" : "light"}
          onPointerUpdate={pointer}
          initialData={initial}
          onPdfImport={enqueue}
          onChange={(els, s) =>
            setEmpty(
              !els.some((el) => !el.isDeleted) &&
                !s.openSidebar &&
                s.activeTool.type === "selection",
            )
          }
        >
          {api && <Navigation api={api} {...nav} />}
        </Excalidraw>
        {empty && (
          <section className="tb tb-welcome">
            <div className="tb-sketch">
              <PenLine />
            </div>
            <h1>С чего начнём урок?</h1>
            <p>Выберите задачу или перенесите PDF на доску</p>
            <div className="tb-row">
              <button className="primary" onClick={() => open("tasks")}>
                <BookOpen />
                Банк задач
              </button>
              <button onClick={pick}>
                <FileUp />
                Импорт PDF
              </button>
              {sheet}
            </div>
            <div className="tb-hints">
              <span>
                <PenLine /> Ручка <kbd>P</kbd>
              </span>
              <span>
                <Images /> Скриншот <kbd>Ctrl V</kbd>
              </span>
            </div>
          </section>
        )}
      </main>
      {api && modal === "tasks" && <Tasks api={api} close={() => open("")} />}
      {api && modal === "sheet" && (
        <Sheets api={api} current={nav.current} close={() => open("")} />
      )}
      {api && modal === "export" && (
        <Export
          api={api}
          doc={doc}
          current={nav.current}
          close={() => open("")}
        />
      )}
      {api && modal === "backup" && (
        <Backup
          doc={doc}
          api={api}
          replace={(entries) => saving.current!.replace(entries)}
          close={() => open("")}
        />
      )}
      {jobs.length > 0 && api && (
        <Import
          key={jobs.length}
          api={api}
          doc={doc}
          job={jobs[0]}
          close={() => queue((list) => list.slice(1))}
        />
      )}
    </>
  );
}
