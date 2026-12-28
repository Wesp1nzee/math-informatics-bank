import { presentation, emptyStage } from "./presentation";

const picker = vi.hoisted(() => vi.fn());
vi.mock("./room", () => ({
  win: {
    navigator: { mediaDevices: { getDisplayMedia: picker } },
    DOMException,
  },
}));

function setup() {
  const send = vi.fn();
  const replace = vi.fn().mockResolvedValue(undefined);
  const render = vi.fn();
  const warn = vi.fn();
  const track = { readyState: "live", stop: vi.fn(), onended: () => {} };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  picker.mockResolvedValue(stream);
  const share = presentation(true, send, replace, render, warn);
  return { send, replace, render, warn, track, share };
}

describe("screen presentation", () => {
  it("only sends after admission and respects the browser stop control", async () => {
    const { send, replace, render, track, share } = setup();
    share.toggle();
    await Promise.resolve();
    expect(picker).toHaveBeenLastCalledWith(
      expect.objectContaining({ audio: false }),
    );
    expect(send).toHaveBeenCalledWith(true);
    expect(replace).not.toHaveBeenCalled();
    share.setPresenter(true);
    expect(replace).toHaveBeenCalledWith(track);
    track.onended();
    expect(replace).toHaveBeenLastCalledWith(null);
    expect(send).toHaveBeenLastCalledWith(false);
    expect(render).toHaveBeenLastCalledWith(emptyStage);
  });

  it("discards a late selection after disconnect", async () => {
    const { send, replace, track, share } = setup();
    share.toggle();
    share.close();
    await Promise.resolve();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("releases capture when the other participant wins a simultaneous request", async () => {
    const { track, share, render, replace } = setup();
    share.toggle();
    await Promise.resolve();
    share.setPresenter(false);
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalledWith(track);
    expect(render).toHaveBeenLastCalledWith(
      expect.objectContaining({ source: "remote", pending: false }),
    );
  });

  it("allows retry after cancelling the picker", async () => {
    const { share, render, warn, send } = setup();
    picker.mockRejectedValueOnce(
      new DOMException("cancelled", "NotAllowedError"),
    );
    share.toggle();
    await Promise.resolve();
    expect(render).toHaveBeenLastCalledWith(emptyStage);
    expect(warn).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    share.toggle();
    await Promise.resolve();
    expect(send).toHaveBeenCalledWith(true);
    share.close();
  });
});
