import { win } from "./room";

export type Stage = {
  source: "local" | "remote" | null;
  stream: MediaStream | null;
  pending: boolean;
};

export const emptyStage: Stage = { source: null, stream: null, pending: false };

// One lifetime per admitted pair. A late picker result must never reach a
// different peer, even if the same lesson was rejoined in the meantime.
export function presentation(
  host: boolean,
  send: (active: boolean) => void,
  replace: (track: MediaStreamTrack | null) => Promise<void>,
  render: (stage: Stage) => void,
  warn: (message: string) => void,
) {
  let capture: MediaStream | null = null;
  let remote: MediaStream | null = null;
  let presenter: boolean | null = null;
  let closed = false;
  let generation = 0;
  let pending = false;

  function update() {
    render({
      source:
        presenter === null ? null : presenter === host ? "local" : "remote",
      stream: presenter === host ? capture : remote,
      pending,
    });
  }

  function release() {
    generation++;
    pending = false;
    if (capture) {
      capture.getTracks().forEach((track) => track.stop());
      capture = null;
      if (!closed) {
        void replace(null).catch(() => {});
      }
    }
  }

  function stop() {
    const active = capture || presenter !== null;
    release();
    presenter = null;
    update();
    if (active && !closed) {
      send(false);
    }
  }

  async function start() {
    if (closed || pending || presenter !== null) {
      return;
    }
    const devices = win.navigator.mediaDevices;
    if (!devices?.getDisplayMedia) {
      warn(
        "Для показа экрана откройте занятие на компьютере в браузере с поддержкой демонстрации.",
      );
      return;
    }
    const key = ++generation;
    pending = true;
    update();
    try {
      const stream = await devices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
      if (key !== generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      capture = stream;
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== "live") {
        throw new Error("Missing capture");
      }
      track.contentHint = "detail";
      track.onended = () => {
        if (key === generation) {
          stop();
        }
      };
      send(true);
    } catch (error) {
      if (key !== generation) {
        return;
      }
      release();
      update();
      if (
        !(
          error instanceof win.DOMException &&
          ["NotAllowedError", "AbortError"].includes(error.name)
        )
      ) {
        warn(
          "Не удалось показать экран. Проверьте разрешения браузера и системы.",
        );
      }
    }
  }

  return {
    interrupt() {
      if (pending || capture) {
        stop();
      }
    },
    toggle() {
      if (presenter === null) {
        void start();
      } else if (host || presenter === host) {
        stop();
      }
    },
    setRemote(track: MediaStreamTrack) {
      remote = new win.MediaStream([track]);
      update();
    },
    setPresenter(owner: boolean | null) {
      if (owner === presenter || closed) {
        return;
      }
      if (owner === host) {
        if (!capture) {
          return;
        }
        pending = false;
        const key = generation;
        void replace(capture.getVideoTracks()[0]).catch(() => {
          if (key === generation) {
            stop();
            warn("Не удалось передать экран. Попробуйте выбрать другое окно.");
          }
        });
      } else {
        release();
      }
      presenter = owner;
      update();
    },
    close() {
      closed = true;
      release();
      render(emptyStage);
    },
  };
}
