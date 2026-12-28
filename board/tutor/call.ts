import { useCallback, useEffect, useRef, useState } from "react";

import type { Collaborator } from "@excalidraw/excalidraw/types";

import { emptyStage, presentation } from "./presentation";

import { endpoint, win } from "./room";
import { publish, viewer } from "./sync";

import type { Stage } from "./presentation";

import type { Editor } from "./model";

type Devices = { audio: boolean; video: boolean };
type Signal = {
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  restart?: boolean;
};
export type Participant = { name: string; request: string; admitted: boolean };

export function useDevices() {
  const [stream, setStream] = useState(() => new win.MediaStream());
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const local = useRef(stream);
  const active = useRef(true);
  function refresh() {
    local.current = new win.MediaStream(
      local.current.getTracks().filter((track) => track.readyState === "live"),
    );
    setStream(local.current);
  }
  const stop = useCallback(() => {
    active.current = false;
    local.current.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => {
    win.addEventListener("pagehide", stop);
    return () => {
      win.removeEventListener("pagehide", stop);
      stop();
    };
  }, [stop]);
  async function toggle(kind: keyof Devices) {
    warn("");
    working(true);
    try {
      const current = local.current
        .getTracks()
        .find((track) => track.kind === kind);
      if (current) {
        current.stop();
      } else {
        const input = await win.navigator.mediaDevices.getUserMedia({
          [kind]: true,
        });
        for (const track of input.getTracks()) {
          if (!active.current) {
            track.stop();
            continue;
          }
          local.current.addTrack(track);
          track.onended = refresh;
        }
      }
      refresh();
    } catch {
      warn(
        `${
          kind === "audio" ? "Микрофон недоступен." : "Камера недоступна."
        } Проверьте устройство и разрешения браузера.`,
      );
    } finally {
      working(false);
    }
  }
  return { stream, toggle, error, busy, stop };
}

// One offerer, three stable tracks. Screen and camera are always separate.
function call(
  host: boolean,
  iceServers: RTCIceServer[],
  signal: (data: Signal) => void,
  remote: (stream: MediaStream | null) => void,
  status: (text: string) => void,
  connected: (ready: boolean) => void,
  present: (active: boolean) => void,
  render: (stage: Stage) => void,
  warn: (message: string) => void,
) {
  const pc = new win.RTCPeerConnection({ iceServers });
  const received = new win.MediaStream();
  let local: MediaStream;
  let closed = false;
  let retry = 0;
  // Some browser policies suppress all direct candidates without firing "failed".
  const watchdog = win.setInterval(() => {
    if (pc.connectionState !== "connected" && !closed) {
      status("Звонок недоступен · доска работает");
      if (host) {
        handle({ restart: true });
      }
    }
  }, 20000);
  let queue = Promise.resolve();
  const candidates: RTCIceCandidateInit[] = [];
  if (host) {
    pc.addTransceiver("audio", { direction: "sendrecv" });
    pc.addTransceiver("video", { direction: "sendrecv" });
    pc.addTransceiver("video", { direction: "sendrecv" });
  }
  // The answerer receives the same m-line order as the teacher's offer.
  const screen = () =>
    pc.getTransceivers().filter((t) => t.receiver.track.kind === "video")[1];
  const sharing = presentation(
    host,
    present,
    async (track) => {
      await screen().sender.replaceTrack(track);
    },
    render,
    warn,
  );
  pc.ontrack = ({ track, transceiver }) => {
    if (transceiver === screen()) {
      sharing.setRemote(track);
      return;
    }
    received.addTrack(track);
    remote(new win.MediaStream(received.getTracks()));
  };
  pc.onicecandidate = ({ candidate }) => {
    if (candidate) {
      signal({ candidate: candidate.toJSON() });
    }
  };
  async function replace(stream: MediaStream) {
    local = stream;
    for (const transceiver of pc.getTransceivers()) {
      if (transceiver === screen()) {
        continue;
      }
      const track = stream
        .getTracks()
        .find((t) => t.kind === transceiver.receiver.track.kind);
      await transceiver.sender.replaceTrack(track || null);
    }
  }
  async function receive(data: Signal) {
    if (closed) {
      return;
    }
    if (data.restart && host && pc.signalingState === "stable") {
      await pc.setLocalDescription(await pc.createOffer({ iceRestart: true }));
      signal({ description: pc.localDescription! });
    }
    if (
      data.description &&
      data.description.type === (host ? "answer" : "offer")
    ) {
      await pc.setRemoteDescription(data.description);
      for (const candidate of candidates.splice(0)) {
        await pc.addIceCandidate(candidate);
      }
      if (!host) {
        pc.getTransceivers().forEach((t) => {
          t.direction = "sendrecv";
        });
        await replace(local);
        await pc.setLocalDescription(await pc.createAnswer());
        signal({ description: pc.localDescription! });
      }
    }
    if (data.candidate) {
      if (pc.remoteDescription) {
        await pc.addIceCandidate(data.candidate);
      } else {
        candidates.push(data.candidate);
      }
    }
  }
  function handle(data: Signal) {
    queue = queue
      .then(() => receive(data))
      .catch(() => {
        if (!closed) {
          status("Ошибка звонка");
        }
      });
  }
  pc.onconnectionstatechange = () => {
    if (closed) {
      return;
    }
    const state = pc.connectionState;
    connected(state === "connected");
    win.clearTimeout(retry);
    if (state === "connected") {
      status("На связи");
    }
    if (state === "disconnected" || state === "failed") {
      sharing.interrupt();
      status("Восстановление звонка…");
      retry = win.setTimeout(
        () => (host ? handle({ restart: true }) : signal({ restart: true })),
        2500,
      );
    }
  };
  return {
    handle,
    sharing,
    set(stream: MediaStream) {
      void replace(stream).catch(() => {
        if (!closed) {
          status("Ошибка устройства");
        }
      });
    },
    close() {
      closed = true;
      win.clearInterval(watchdog);
      win.clearTimeout(retry);
      sharing.close();
      pc.close();
      remote(null);
    },
  };
}

export function useConnection(
  host: boolean,
  api: Editor | undefined,
  local: MediaStream,
  finished: (code: number) => void,
) {
  const [connected, setConnected] = useState(false);
  const [stage, setStage] = useState(emptyStage);
  const [screenError, warn] = useState("");
  const sharing = useRef<ReturnType<typeof presentation> | null>(null);
  const [online, setOnline] = useState(false);
  const [status, setStatus] = useState("Подключаемся…");
  const [guest, setGuest] = useState<Participant | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<Devices>({
    audio: false,
    video: false,
  });
  const publisher = useRef<ReturnType<typeof publish> | null>(null);
  const latest = useRef(local);
  const update = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = local;
    update.current();
  }, [local]);
  useEffect(() => {
    if (!api) {
      return;
    }
    let stopped = false;
    let reconnect = 0;
    let attempts = 0;
    let ws: WebSocket;
    let receiver: ReturnType<typeof viewer> | undefined;
    let rtc: ReturnType<typeof call> | undefined;
    let ice: RTCIceServer[] = [];
    let pair = "";
    function send(type: string, data: unknown) {
      if (pair && ws.readyState === 1) {
        ws.send(JSON.stringify({ type, pair, data }));
      }
    }
    update.current = () => {
      const stream = latest.current;
      rtc?.set(stream);
      send("devices", {
        audio: !!stream.getAudioTracks().length,
        video: !!stream.getVideoTracks().length,
      });
    };
    function reset() {
      pair = "";
      sharing.current = null;
      rtc?.close();
      rtc = undefined;
      receiver?.stop();
      receiver = undefined;
      publisher.current?.stop();
      publisher.current = null;
      setDevices({ audio: false, video: false });
      setConnected(false);
      setOnline(false);
    }
    function connect() {
      const url = new URL(`${endpoint}/ws`, win.location.href);
      url.protocol = win.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new win.WebSocket(url);
      ws.onclose = ({ code }) => {
        reset();
        if (stopped) {
          return;
        }
        if ([4403, 4409, 4410].includes(code)) {
          finished(code);
          return;
        }
        setStatus("Переподключение…");
        reconnect = win.setTimeout(
          connect,
          Math.min(10000, 500 * 2 ** attempts++),
        );
      };
      ws.onmessage = ({ data }) => {
        const msg = JSON.parse(data);
        if (msg.type === "hello") {
          ice = msg.ice;
          attempts = 0;
          setStatus(host ? "Ждём ученика" : "Ждём преподавателя");
        } else if (msg.type === "participant") {
          setGuest(msg.request ? msg : null);
        } else if (msg.type === "offline") {
          reset();
          setStatus("Собеседник отключился");
        } else if (msg.type === "online") {
          reset();
          pair = msg.pair;
          setOnline(true);
          if (host) {
            publisher.current = publish(
              api!,
              win,
              (part) => send("board", part),
              () => ws.bufferedAmount > 300000,
            );
          } else {
            receiver = viewer(api!);
          }
          setStatus("Соединяем звонок…");
          try {
            rtc = call(
              host,
              ice,
              (payload) => send("signal", payload),
              setRemote,
              setStatus,
              setConnected,
              (active) => send("present", { active }),
              setStage,
              warn,
            );
            sharing.current = rtc.sharing;
            update.current();
            if (host) {
              rtc.handle({ restart: true });
            }
          } catch {
            setStatus("Доступна только доска");
          }
        } else if (pair && msg.pair === pair) {
          if (msg.type === "presenter") {
            rtc?.sharing.setPresenter(msg.host);
          }
          if (msg.type === "signal") {
            rtc?.handle(msg.data);
          }
          if (msg.type === "devices") {
            setDevices(msg.data);
          }
          if (msg.type === "board") {
            receiver?.receive(msg.data);
          }
        }
      };
    }
    connect();
    const hide = () => rtc?.sharing.close();
    win.addEventListener("pagehide", hide);
    return () => {
      win.removeEventListener("pagehide", hide);
      stopped = true;
      win.clearTimeout(reconnect);
      update.current = () => {};
      ws.onmessage = null;
      ws.onclose = null;
      ws.close();
      reset();
    };
  }, [host, api, finished]);
  return {
    guest,
    connected,
    stage,
    screenError,
    dismissScreenError: () => warn(""),
    toggleScreen: () => {
      warn("");
      sharing.current?.toggle();
    },
    status,
    online,
    remote,
    devices,
    pointer: (data: Collaborator) => publisher.current?.pointer(data),
  };
}
