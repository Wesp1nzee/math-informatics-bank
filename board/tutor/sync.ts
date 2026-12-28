import { CaptureUpdateAction } from "@excalidraw/element";
import { getNormalizedZoom } from "@excalidraw/excalidraw/scene/normalize";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type {
  AppState,
  BinaryFileData,
  Collaborator,
  SocketId,
} from "@excalidraw/excalidraw/types";

import type { Editor } from "./model";

type View = {
  x: number;
  y: number;
  width: number;
  height: number;
  theme: AppState["theme"];
  background: string;
  grid: boolean;
};

type Patch = {
  view: View;
  changes: ExcalidrawElement[];
  order?: string[];
  cursor?: Collaborator;
};
export type Part = { lane: "file" | "scene"; text: string; last: boolean };

export function fit(view: View, width: number, height: number) {
  const value = getNormalizedZoom(
    Math.min(width / view.width, height / view.height),
  );
  return {
    zoom: { value },
    scrollX: (width / value - view.width) / 2 - view.x,
    scrollY: (height / value - view.height) / 2 - view.y,
    theme: view.theme,
    viewBackgroundColor: view.background,
    gridModeEnabled: view.grid,
  };
}

// Files use a separate queue so a large PDF cannot stall the pen or pointer.
export function* chunks(lane: Part["lane"], data: unknown): Generator<Part> {
  const text = JSON.stringify(data);
  const size = 48000;
  for (let i = 0; i < text.length; ) {
    let end = Math.min(i + size, text.length);
    // Each chunk must be valid UTF-8 when the server forwards it separately.
    const lastUnit = text.charCodeAt(end - 1);
    if (lastUnit >= 0xd800 && lastUnit <= 0xdbff) {
      end--;
    }
    yield {
      lane,
      text: text.slice(i, end),
      last: end === text.length,
    };
    i = end;
  }
}

export function publish(
  api: Editor,
  win: Window,
  send: (part: Part) => void,
  busy: () => boolean,
) {
  let dirty = true;
  let previous = new Map<string, number>();
  let order: string[] = [];
  let cursor: Collaborator | undefined;
  const sent = new Set<string>();
  const queue: BinaryFileData[] = [];
  let file: Generator<Part> | undefined;
  let scene: Generator<Part> | undefined;
  const off = api.onChange(() => {
    dirty = true;
  });
  let lastView = "";
  let moved = false;
  function collect() {
    dirty = false;
    const state = api.getAppState();
    const elements: ExcalidrawElement[] = [...api.getSceneElements()];
    // The editor keeps in-progress freehand paths outside the committed scene.
    const active = state.newElement;
    if (
      active &&
      !active.isDeleted &&
      !elements.some((el) => el.id === active.id)
    ) {
      elements.push(active);
    }
    const view: View = {
      x: -state.scrollX,
      y: -state.scrollY,
      width: state.width / state.zoom.value,
      height: state.height / state.zoom.value,
      background: state.viewBackgroundColor,
      theme: state.theme,
      grid: state.gridModeEnabled,
    };
    const changes: ExcalidrawElement[] = [];
    const versions = new Map<string, number>();
    const files = api.getFiles();
    for (const el of elements) {
      if (
        el.type === "image" &&
        el.fileId &&
        !sent.has(el.fileId) &&
        files[el.fileId]
      ) {
        sent.add(el.fileId);
        queue.push(files[el.fileId]);
      }
      versions.set(el.id, el.versionNonce);
      if (previous.get(el.id) !== el.versionNonce || el === active) {
        // Do not share source PDF names, references, or editor-only metadata.
        changes.push({ ...el, customData: undefined, link: null });
      }
    }
    const ids = Array.from(versions.keys());
    const changed =
      !lastView ||
      order.length !== ids.length ||
      ids.some((key, i) => order[i] !== key);
    const signature = JSON.stringify(view);
    if (changed || changes.length || lastView !== signature || moved) {
      const patch: Patch = {
        view,
        changes,
        order: changed ? ids : undefined,
        cursor: moved ? cursor : undefined,
      };
      scene = chunks("scene", patch);
    }
    moved = false;
    order = ids;
    previous = versions;
    lastView = signature;
  }
  const timer = win.setInterval(() => {
    if (busy()) {
      return;
    }
    if (!scene && (dirty || moved)) {
      collect();
    }
    for (let i = 0; i < 6 && !busy(); i++) {
      if (!scene && !file && queue.length) {
        file = chunks("file", queue.shift());
      }
      const stream = scene || file;
      if (!stream) {
        break;
      }
      const next = stream.next();
      if (!next.done) {
        send(next.value);
      }
      if (next.done || next.value.last) {
        if (stream === scene) {
          scene = undefined;
        } else {
          file = undefined;
        }
      }
    }
  }, 33);
  return {
    pointer(next: Collaborator) {
      cursor = next;
      moved = true;
    },
    stop() {
      off();
      win.clearInterval(timer);
    },
  };
}

export function viewer(api: Editor) {
  const partial = { file: "", scene: "" };
  let view: View | undefined;
  let size = "";
  const off = api.onChange((_, state) => {
    const next = `${state.width}x${state.height}`;
    if (view && next !== size) {
      size = next;
      api.updateScene({
        appState: fit(view, state.width, state.height),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    }
  });
  const byId = new Map<string, ExcalidrawElement>();
  let order: string[] = [];
  return {
    receive(part: Part) {
      partial[part.lane] += part.text;
      if (!part.last) {
        return;
      }
      const data = JSON.parse(partial[part.lane]);
      partial[part.lane] = "";
      if (part.lane === "file") {
        api.addFiles([data]);
        return;
      }
      const patch: Patch = data;
      for (const el of patch.changes) {
        byId.set(el.id, el);
      }
      if (patch.order) {
        order = patch.order;
        const keep = new Set(order);
        for (const key of byId.keys()) {
          if (!keep.has(key)) {
            byId.delete(key);
          }
        }
      }
      view = patch.view;
      const state = api.getAppState();
      size = `${state.width}x${state.height}`;
      api.updateScene({
        elements:
          patch.order || patch.changes.length
            ? order.map((key) => byId.get(key)!)
            : undefined,
        appState: fit(view, state.width, state.height),
        collaborators: patch.cursor
          ? new Map([["teacher" as SocketId, patch.cursor]])
          : undefined,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    },
    stop() {
      off();
    },
  };
}
