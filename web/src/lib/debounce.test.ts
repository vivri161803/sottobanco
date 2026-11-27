import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { debounce } from "./debounce";

describe("debounce", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("T14-A4 dopo 200 ms senza battute parte una sola ricerca", () => {
    const search = vi.fn();
    const onInput = debounce(search, 200);
    onInput("d");
    vi.advanceTimersByTime(100);
    onInput("du");
    vi.advanceTimersByTime(100);
    onInput("dun");
    vi.advanceTimersByTime(199);
    expect(search).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("dun");
    vi.advanceTimersByTime(1000);
    expect(search).toHaveBeenCalledTimes(1);
  });
});
