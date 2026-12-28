import { useState, useRef, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Maximize,
  Mic,
  MicOff,
  Minimize,
  Moon,
  PhoneOff,
  Sun,
  ArrowRight,
  X,
  MonitorUp,
  ScreenShareOff,
  Presentation,
  Users,
  Video as VideoIcon,
  UserRound,
  Link2,
  PanelRight,
  PanelRightClose,
} from "lucide-react";
import { Excalidraw } from "@excalidraw/excalidraw";

import "@fontsource/jetbrains-mono/500.css";

import "@fontsource-variable/onest";

import { Board } from "./Board";
import { message, selectBoard } from "./files";
import { readBoard } from "./storage";
import { doc, win, root, endpoint, id, request } from "./room";
import { useConnection, useDevices } from "./call";

import "./room.css";

import type { BoardData } from "./storage";
import type { Lesson } from "./room";
import type { Editor } from "./model";

type Local = ReturnType<typeof useDevices>;
type Member = { lesson: Lesson; initial?: BoardData };

function Brand() {
  return (
    <span className="meet-brand">
      <svg viewBox="0 0 44 36" width="42" aria-hidden>
        <path
          d="M5 28 12 9C13.6 4.7 18.2 5.2 18.2 10L18 26C18 30 21.6 30 23 26L30 9C31.5 5 36 5 36.3 10L39 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
        />
      </svg>
      <span>mimir</span>
      <b>meet</b>
    </span>
  );
}

function Video({
  stream,
  label,
  local = false,
  camera,
  audio,
}: {
  stream: MediaStream | null;
  label: string;
  local?: boolean;
  camera: boolean;
  audio: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, block] = useState(false);
  useEffect(() => {
    const video = ref.current!;
    let active = true;
    video.srcObject = stream;
    if (stream) {
      video
        .play()
        .then(() => active && block(false))
        .catch(() => active && block(true));
    }
    return () => {
      active = false;
      video.srcObject = null;
    };
  }, [stream]);
  return (
    <div className="video-tile">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={local}
        className={local ? "self" : ""}
        style={{ opacity: camera ? 1 : 0 }}
      />
      {!camera && (
        <span className="avatar" aria-hidden>
          {local ? (
            <UserRound size={40} />
          ) : (
            label.trim().charAt(0).toUpperCase()
          )}
        </span>
      )}
      {!audio && (
        <span className="muted" title="Микрофон выключен">
          <MicOff size={16} />
        </span>
      )}
      <span className="caption">{label}</span>
      {blocked && stream && (
        <button
          className="unlock"
          onClick={() => ref.current?.play().then(() => block(false))}
        >
          Включить воспроизведение
        </button>
      )}
    </div>
  );
}

function Self({ media }: { media: Local }) {
  return (
    <Video
      stream={media.stream}
      label="Вы"
      local
      camera={!!media.stream.getVideoTracks().length}
      audio={!!media.stream.getAudioTracks().length}
    />
  );
}

function Controls({ media }: { media: Local }) {
  return (
    <>
      {(["audio", "video"] as const).map((kind) => {
        const enabled = media.stream.getTracks().some((t) => t.kind === kind);
        const Icon =
          kind === "audio"
            ? enabled
              ? Mic
              : MicOff
            : enabled
            ? Camera
            : CameraOff;
        const label = kind === "audio" ? "микрофон" : "камеру";
        return (
          <button
            key={kind}
            aria-pressed={enabled}
            disabled={media.busy}
            className={`device ${enabled ? "active" : ""}`}
            title={(enabled ? "Выключить " : "Включить ") + label}
            onClick={() => media.toggle(kind)}
          >
            <Icon size={20} />
          </button>
        );
      })}
    </>
  );
}

function Display({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    video.srcObject = stream;
    return () => {
      video.srcObject = null;
    };
  }, [stream]);
  return (
    <video
      className="display"
      ref={ref}
      autoPlay
      muted
      playsInline
      aria-label="Демонстрация экрана"
    />
  );
}

function Timer() {
  const [start] = useState(() => Date.now());
  const [elapsed, tick] = useState(0);
  useEffect(() => {
    const interval = win.setInterval(() => tick(Date.now() - start), 1000);
    return () => win.clearInterval(interval);
  }, [start]);
  return <time>{new Date(elapsed).toISOString().slice(11, 19)}</time>;
}

function Live({
  member,
  media,
  exit,
}: {
  member: Member;
  media: Local;
  exit: (text: string) => void;
}) {
  const { lesson, initial } = member;
  const host = lesson.role === "teacher";
  const [ended, end] = useState(!!lesson.ended);
  const [api, ready] = useState<Editor>();
  const [full, fullscreen] = useState(false);
  const [videoMode, videosOnly] = useState(false);
  const [people, listPeople] = useState(false);
  const [panel, show] = useState(true);
  const [copied, mark] = useState(false);
  const [error, warn] = useState("");
  const [dark, theme] = useState(
    () => win.localStorage.getItem("theme") === "dark",
  );
  const { stop } = media;
  const finished = useCallback(
    (code: number) => {
      stop();
      if (host && code === 4410) {
        end(true);
      } else {
        exit(
          code === 4409
            ? "Занятие открыто в другой вкладке."
            : code === 4410
            ? "Занятие завершено."
            : "Доступ к занятию закрыт.",
        );
      }
    },
    [host, exit, stop],
  );
  const {
    status,
    guest,
    online,
    remote,
    devices,
    pointer,
    stage,
    connected,
    screenError,
    dismissScreenError,
    toggleScreen,
  } = useConnection(host, ended ? undefined : api, media.stream, finished);
  const presenting = !!stage.source && !ended;
  const gallery = videoMode && !ended && !presenting;
  const otherName = host ? guest?.name || "Ученик" : "Преподаватель";
  const canStop = host || stage.source === "local";
  const screenTitle =
    !connected && !presenting
      ? "Показ экрана доступен после подключения собеседника"
      : presenting
      ? canStop
        ? "Остановить показ"
        : "Преподаватель показывает экран"
      : stage.pending
      ? "Выберите окно"
      : "Показать экран";
  useEffect(() => {
    if (presenting) {
      videosOnly(false);
    }
  }, [presenting]);
  useEffect(() => {
    const update = () => fullscreen(!!doc.fullscreenElement);
    doc.addEventListener("fullscreenchange", update);
    return () => doc.removeEventListener("fullscreenchange", update);
  }, []);
  async function copy() {
    const url = `${win.location.origin}/urok/${id}#${lesson.invitation}`;
    try {
      await win.navigator.clipboard.writeText(url);
      mark(true);
      win.setTimeout(() => mark(false), 2000);
    } catch {
      win.prompt("Скопируйте ссылку для ученика", url);
    }
  }
  async function decide(allow: boolean) {
    if (!guest) {
      return;
    }
    if (guest.admitted && !allow && !win.confirm("Отключить ученика?")) {
      return;
    }
    try {
      warn("");
      await request(`${endpoint}/admit`, { request: guest.request, allow });
    } catch (e) {
      warn(message(e));
    }
  }
  async function leave() {
    if (!host) {
      media.stop();
      exit("Вы вышли из занятия.");
      return;
    }
    if (
      !win.confirm(
        "Завершить занятие для всех? Доска останется в этом браузере.",
      )
    ) {
      return;
    }
    try {
      await request(`${endpoint}/end`, {});
      finished(4410);
    } catch (e) {
      warn(message(e));
    }
  }
  return (
    <div className={`room${dark ? " night" : ""}`}>
      <header className="room-top">
        <div className="room-ident">
          {host && (
            <a className="icon-btn" href="/uroki" title="Мои занятия">
              <ArrowLeft size={20} />
            </a>
          )}
          <Brand />
          <span
            className={`connection${online ? " connected" : ""}`}
            role="status"
          >
            {ended ? "Локальная доска" : status}
          </span>
        </div>
        {presenting ? (
          <div className="presenting" role="status">
            <MonitorUp size={18} />
            <span>
              {stage.source === "local"
                ? "Вы показываете экран"
                : `Экран · ${otherName}`}
            </span>
            {canStop && <button onClick={toggleScreen}>Остановить</button>}
          </div>
        ) : (
          !ended && (
            <div className="modes" role="group" aria-label="Вид занятия">
              <button aria-pressed={!gallery} onClick={() => videosOnly(false)}>
                <Presentation size={18} />
                Доска
              </button>
              <button aria-pressed={gallery} onClick={() => videosOnly(true)}>
                <VideoIcon size={18} />
                Видео
              </button>
            </div>
          )
        )}
        <div className="room-actions">
          {host && !ended && (
            <button
              onClick={copy}
              className="invite"
              title="Скопировать ссылку"
            >
              {copied ? <Check size={18} /> : <Link2 size={18} />}
              <span>{copied ? "Скопировано" : "Пригласить"}</span>
            </button>
          )}
          {!ended && (
            <button
              className="people"
              title="Участники"
              aria-expanded={people}
              onClick={() => listPeople(!people)}
            >
              <Users size={20} />
              {online ? 2 : 1}
            </button>
          )}
        </div>
      </header>
      {people && !ended && (
        <aside className="people-list">
          <div>
            <strong>Участники</strong>
            <button title="Закрыть" onClick={() => listPeople(false)}>
              <X size={18} />
            </button>
          </div>
          <p>Вы · {host ? "Преподаватель" : lesson.name}</p>
          <p>{online ? otherName : "Собеседник не подключён"}</p>
          {host && guest?.admitted && (
            <button
              className="remove"
              onClick={() => {
                listPeople(false);
                void decide(false);
              }}
            >
              Отключить ученика
            </button>
          )}
        </aside>
      )}
      <div className={`workspace${gallery ? " gallery" : ""}`}>
        <div
          className={`scene${presenting || gallery ? " backstage" : ""}`}
          inert={presenting || gallery}
        >
          {host && initial ? (
            <Board
              initial={initial}
              visible={!gallery && !presenting}
              dark={dark}
              onReady={ready}
              pointer={({ pointer: p, button }) =>
                pointer({ pointer: p, button, username: "Преподаватель" })
              }
            />
          ) : (
            <main className="viewer">
              <Excalidraw
                interaction={false}
                ui={false}
                viewModeEnabled
                aiEnabled={false}
                langCode="ru-RU"
                validateEmbeddable={false}
                onInitialize={ready}
              />
            </main>
          )}
        </div>
        {presenting && <Display stream={stage.stream} />}
        {!ended && (
          <aside className={`videos${panel || gallery ? "" : " hidden-panel"}`}>
            <Video
              label={otherName}
              stream={remote}
              camera={devices.video}
              audio={devices.audio}
            />
            <Self media={media} />
          </aside>
        )}
      </div>
      {host && !ended && guest && !guest.admitted && (
        <div className="admission" role="alert">
          <strong>{guest.name} просит войти</strong>
          <button onClick={() => decide(false)}>
            <X size={16} />
            Отклонить
          </button>
          <button className="accept" onClick={() => decide(true)}>
            <Check size={16} />
            Впустить
          </button>
        </div>
      )}
      <footer className="room-bottom">
        <div className="details">
          {!ended && <Timer />}
          <strong>{lesson.title}</strong>
        </div>
        {!ended && (
          <div className="controls">
            <Controls media={media} />
            <button
              className="present"
              aria-pressed={presenting}
              disabled={stage.pending || (presenting ? !canStop : !connected)}
              title={screenTitle}
              onClick={toggleScreen}
            >
              {presenting ? (
                <ScreenShareOff size={22} />
              ) : (
                <MonitorUp size={22} />
              )}
            </button>
            <button
              className="hangup"
              title={host ? "Завершить" : "Выйти"}
              onClick={leave}
            >
              <PhoneOff size={22} />
            </button>
          </div>
        )}
        <div className="tools">
          {!gallery && !presenting && (
            <button
              title="Сменить тему"
              onClick={() => {
                theme(!dark);
                win.localStorage.setItem("theme", dark ? "light" : "dark");
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          )}
          {!ended && !gallery && (
            <button
              title="Показать или скрыть видео"
              onClick={() => show(!panel)}
            >
              {panel ? <PanelRightClose /> : <PanelRight />}
            </button>
          )}
          {doc.fullscreenEnabled && (
            <button
              title="Полноэкранный режим"
              onClick={() =>
                full
                  ? doc.exitFullscreen()
                  : doc.documentElement.requestFullscreen()
              }
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
      </footer>
      {(error || screenError || media.error) && !ended && (
        <div
          role="alert"
          className="issue"
          onClick={() => {
            warn("");
            dismissScreenError();
          }}
        >
          {error || screenError || media.error}
        </div>
      )}
    </div>
  );
}

const inviteKey = `invitation:${id}`;
const invitation =
  win.location.hash.slice(1) || win.sessionStorage.getItem(inviteKey);
if (win.location.hash) {
  win.sessionStorage.setItem(inviteKey, win.location.hash.slice(1));
  win.history.replaceState(null, "", win.location.pathname);
}

function Lobby() {
  const [lesson, set] = useState<Lesson>();
  const [member, enter] = useState<Member>();
  const [error, warn] = useState("");
  const [notice, exit] = useState("");
  const [name, rename] = useState("");
  const [busy, work] = useState(false);
  const media = useDevices();
  const { stop } = media;
  async function start(item: Lesson) {
    if (item.role === "student") {
      enter({ lesson: item });
      return;
    }
    const store = `lesson:${item.owner}:${id}`;
    work(true);
    try {
      await win.navigator.locks.request(
        store,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            throw new Error("Доска уже открыта в другой вкладке.");
          }
          selectBoard(store);
          const initial = await readBoard();
          enter({ lesson: item, initial });
          await new Promise<void>(() => {});
        },
      );
    } catch (e) {
      work(false);
      warn(message(e));
    }
  }
  useEffect(() => {
    if (notice || member) {
      return;
    }
    let active = true;
    const waiting = lesson?.role === "waiting";
    if (lesson && !waiting) {
      return;
    }
    async function check() {
      try {
        const item = await request<Lesson>(endpoint);
        if (!active) {
          return;
        }
        warn("");
        if (item.role !== "visitor") {
          win.sessionStorage.removeItem(inviteKey);
        }
        if (item.role === "ended") {
          stop();
          exit("Занятие завершено.");
        } else if (item.role === "visitor" && waiting) {
          stop();
          exit("Преподаватель отклонил заявку.");
        } else if ((waiting && item.role === "student") || item.ended) {
          set(item);
          void start(item);
        } else if (!waiting) {
          set(item);
        }
      } catch (e) {
        if (active) {
          warn(message(e));
        }
      }
    }
    void check();
    const timer = waiting ? win.setInterval(check, 1500) : 0;
    return () => {
      active = false;
      win.clearInterval(timer);
    };
  }, [lesson, member, notice, stop]);
  async function submit() {
    if (!lesson) {
      return;
    }
    if (lesson.role !== "visitor") {
      return start(lesson);
    }
    work(true);
    warn("");
    try {
      set(await request<Lesson>(`${endpoint}/join`, { name, invitation }));
      win.sessionStorage.removeItem(inviteKey);
    } catch (e) {
      warn(message(e));
    } finally {
      work(false);
    }
  }
  if (notice) {
    return (
      <div
        className={
          win.localStorage.getItem("theme") === "dark" ? "gate night" : "gate"
        }
      >
        <div>
          <Brand />
          <h1>{notice}</h1>
          <a href="/">На главную</a>
        </div>
      </div>
    );
  }
  if (member) {
    return <Live member={member} media={media} exit={exit} />;
  }
  const waiting = lesson?.role === "waiting";
  const invalid = lesson?.role === "visitor" && !invitation;
  return (
    <div
      className={
        win.localStorage.getItem("theme") === "dark" ? "gate night" : "gate"
      }
    >
      <div>
        <Brand />
        <div className="gate-grid">
          {lesson && !lesson.ended && !invalid && (
            <section className="preview">
              <Self media={media} />
              <div className="gate-controls">
                <Controls media={media} />
              </div>
            </section>
          )}
          <section>
            <div className="gate-label">Онлайн-занятие</div>
            <h1>
              {waiting
                ? "Ожидаем подтверждения"
                : lesson?.title || "Вход на занятие"}
            </h1>
            {invalid ? (
              <p>Откройте полную ссылку от преподавателя.</p>
            ) : (
              lesson &&
              !lesson.ended && (
                <>
                  <p>
                    {waiting
                      ? "Преподаватель получил вашу заявку. Страница откроется автоматически."
                      : "Проверьте камеру и микрофон перед входом."}
                  </p>
                  {!waiting && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit();
                      }}
                    >
                      {lesson.role === "visitor" && (
                        <label>
                          Ваше имя
                          <input
                            autoFocus
                            placeholder="Введите имя"
                            required
                            maxLength={64}
                            value={name}
                            onChange={(e) => rename(e.target.value)}
                          />
                        </label>
                      )}
                      <button
                        disabled={
                          busy || (lesson.role === "visitor" && !name.trim())
                        }
                        className="enter"
                      >
                        {lesson.role === "visitor"
                          ? "Запросить вход"
                          : "Войти в занятие"}
                        <ArrowRight size={20} />
                      </button>
                    </form>
                  )}
                </>
              )
            )}
            {(!lesson || lesson.ended) && !error && <p>Загружаем доску…</p>}
            {(error || media.error) && (
              <p role="alert">{error || media.error}</p>
            )}
            {lesson?.role === "teacher" && <a href="/uroki">Мои занятия</a>}
          </section>
        </div>
      </div>
    </div>
  );
}

createRoot(root).render(<Lobby />);
