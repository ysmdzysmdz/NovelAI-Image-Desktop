import { describe, expect, it, vi } from "vitest";
import { createTaskViewKeyTracker, isTaskViewWindow } from "./standby-task-view";

describe("Task View detection", () => {
  it.each([0x5b, 0x5c])("recognizes Win+Tab with key %s without repeats", win => {
    const enter = vi.fn(), key = createTaskViewKeyTracker(enter);
    key(win, true); key(9, true); key(9, true);
    expect(enter).toHaveBeenCalledOnce();
    key(9, false); key(win, false); key(9, true);
    expect(enter).toHaveBeenCalledOnce();
    key(9, false); key(win, true); key(9, true);
    expect(enter).toHaveBeenCalledTimes(2);
  });
  it.each([0xa0, 0xa2, 0xa4])("ignores extra modifier %s", modifier => {
    const enter = vi.fn(), key = createTaskViewKeyTracker(enter);
    key(modifier, true); key(0x5b, true); key(9, true);
    expect(enter).not.toHaveBeenCalled();
  });
  it("ignores Alt+Tab, Win+D, plain Tab and unrelated shell windows", () => {
    const enter = vi.fn(), key = createTaskViewKeyTracker(enter);
    key(0xa4, true); key(9, true); key(9, false); key(0xa4, false);
    key(0x5b, true); key(0x44, true); key(0x5b, false); key(9, true);
    expect(enter).not.toHaveBeenCalled();
    expect(isTaskViewWindow("XamlExplorerHostIslandWindow", "")).toBe(false);
    expect(isTaskViewWindow("XamlExplorerHostIslandWindow", "Snap Layout")).toBe(false);
    expect(isTaskViewWindow("Chrome_WidgetWin_1", "Task View")).toBe(false);
    expect(isTaskViewWindow("XamlExplorerHostIslandWindow", "任务视图")).toBe(true);
    expect(isTaskViewWindow("MultitaskingViewFrame", "")).toBe(true);
  });
});
