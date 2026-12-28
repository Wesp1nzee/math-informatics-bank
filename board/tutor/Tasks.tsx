import { useEffect, useRef, useState } from "react";
import katex from "katex";
import { toBlob } from "html-to-image";
import { BookOpen, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { CaptureUpdateAction, newImageElement } from "@excalidraw/element";

import "katex/dist/katex.min.css";

import { binary, message } from "./files";
import { doc, request, win } from "./room";

import type { Editor } from "./model";

type Block =
  | { type: "formula"; tex: string; caption?: string }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "paragraph" | "heading" | "quote"; text: string };
type Task = { id: number; title: string; statement: Block[] };

function MathText({
  tex,
  display = false,
}: {
  tex: string;
  display?: boolean;
}) {
  const html = katex.renderToString(tex, {
    displayMode: display,
    trust: false,
    throwOnError: false,
    output: "html",
  });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
function rich(text: string) {
  return text
    .split(/\$([^$]+)\$/g)
    .map((part, i) => (i % 2 ? <MathText key={i} tex={part} /> : part));
}
function Statement({ task }: { task: Task }) {
  return (
    <>
      <strong>
        № {task.id} · {rich(task.title)}
      </strong>
      {task.statement.map((block, i) => {
        if (block.type === "formula") {
          return (
            <div key={i}>
              <MathText tex={block.tex} display />
              {block.caption}
            </div>
          );
        }
        if (block.type === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List key={i}>
              {block.items.map((item, k) => (
                <li key={k}>{rich(item)}</li>
              ))}
            </List>
          );
        }
        return <p key={i}>{rich(block.text)}</p>;
      })}
    </>
  );
}

export function Tasks({ api, close }: { api: Editor; close: () => void }) {
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("");
  const [query, search] = useState("");
  const [offset, page] = useState(0);
  const [tasks, list] = useState<Task[]>([]);
  const [current, choose] = useState<Task | null>(null);
  const [busy, working] = useState(false);
  const [loading, load] = useState(true);
  const [error, warn] = useState("");
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ q: query, offset: String(offset) });
    if (subject) {
      params.set("subject", subject);
    }
    if (level) {
      params.set("level", level);
    }
    const timer = win.setTimeout(async () => {
      load(true);
      warn("");
      try {
        const items = await request<Task[]>(`/api/v1/lessons/tasks?${params}`);
        if (active) {
          list(items);
        }
      } catch (e) {
        if (active) {
          warn(message(e));
        }
      } finally {
        if (active) {
          load(false);
        }
      }
    }, 200);
    return () => {
      active = false;
      win.clearTimeout(timer);
    };
  }, [subject, level, query, offset]);

  async function insert() {
    if (!card.current || !current) {
      return;
    }
    working(true);
    warn("");
    try {
      const node = card.current;
      await doc.fonts.ready;
      const blob = await toBlob(node, {
        pixelRatio: 2,
        width: node.scrollWidth,
        backgroundColor: "#fff",
      });
      if (!blob) {
        throw new Error("Не удалось подготовить условие.");
      }
      const file = await binary(
        new win.File([blob], "task.png", { type: "image/png" }),
      );
      const s = api.getAppState();
      const width = Math.min(node.scrollWidth, (s.width * 0.8) / s.zoom.value);
      const element = newImageElement({
        type: "image",
        fileId: file.id,
        status: "saved",
        x: (s.width / s.zoom.value - width) / 2 - s.scrollX,
        y: 100 / s.zoom.value - s.scrollY,
        width,
        height: (width * node.scrollHeight) / node.scrollWidth,
      });
      api.addFiles([file]);
      api.updateScene({
        elements: [...api.getSceneElementsIncludingDeleted(), element],
        appState: { selectedElementIds: { [element.id]: true } },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      close();
    } catch (e) {
      warn(message(e));
      working(false);
    }
  }
  return (
    <section
      className="tb task-bank"
      onKeyDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="tb-row tb-title">
        <BookOpen />
        <strong>Банк задач</strong>
        <button title="Закрыть" onClick={close} disabled={busy}>
          <X />
        </button>
      </div>
      {current ? (
        <>
          <button onClick={() => choose(null)} disabled={busy}>
            <ChevronLeft />К списку задач
          </button>
          <article>
            <Statement task={current} />
          </article>
          <div className="capture" aria-hidden="true">
            <div ref={card} className="statement">
              <Statement task={current} />
            </div>
          </div>
          <button className="primary" onClick={insert} disabled={busy}>
            <Plus />
            {busy ? "Добавляем…" : "Добавить на доску"}
          </button>
        </>
      ) : (
        <>
          <div className="tb-fields">
            <input
              aria-label="Поиск задачи"
              placeholder="Номер или название"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                page(0);
              }}
            />
            <select
              aria-label="Предмет"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                page(0);
              }}
            >
              <option value="">Все предметы</option>
              <option value="matematika">Математика</option>
              <option value="informatika">Информатика</option>
            </select>
            <select
              aria-label="Сложность"
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                page(0);
              }}
            >
              <option value="">Любая сложность</option>
              <option value="easy">Легко</option>
              <option value="medium">Средне</option>
              <option value="hard">Сложно</option>
            </select>
          </div>
          {loading ? (
            <p>Загружаем…</p>
          ) : (
            <div className="results">
              {!tasks.length && !error && <p>Задач не найдено</p>}
              {tasks.map((task) => (
                <button key={task.id} onClick={() => choose(task)}>
                  <b>№ {task.id}</b>
                  {task.title}
                  <ChevronRight />
                </button>
              ))}
              <div className="tb-row">
                {offset > 0 && (
                  <button onClick={() => page(offset - 20)}>Назад</button>
                )}
                {tasks.length === 20 && (
                  <button onClick={() => page(offset + 20)}>Далее</button>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
