import { beforeEach, describe, expect, it } from "vitest";
import { usePresetManagerNavigation as navigation } from "./preset-manager-navigation";

beforeEach(() => navigation.setState(navigation.getInitialState(), true));

describe("preset manager navigation", () => {
  it("transfers the active dialog and ignores a stale close from another entry point", () => {
    const api = navigation.getState();
    api.openManager("style-trigger");
    api.select("style", "artist-b");
    api.openManager("prompt-trigger");
    api.closeManager("style-trigger");
    expect(navigation.getState().activeManagerId).toBe("prompt-trigger");
    expect(navigation.getState().tabs.style.selectedId).toBe("artist-b");
    api.closeManager("prompt-trigger");
    expect(navigation.getState().activeManagerId).toBeNull();
    expect(navigation.getState().tabs.style.selectedId).toBe("artist-b");
  });

  it("initializes each tab once and preserves intentional empty selection after deletion", () => {
    navigation.getState().initialize("style", "artist-a", "Artists");
    navigation.getState().select("style", "artist-b");
    navigation.getState().clearSelection("style");
    navigation.getState().initialize("style", "artist-a", "Default");
    expect(navigation.getState().tabs.style.selectedId).toBeNull();
    expect(navigation.getState().tabs.style.expandedGroups).toEqual(["Artists"]);
    navigation.getState().initialize("prompt", "scene-a", "Scenes");
    expect(navigation.getState().tabs.prompt.expandedGroups).toEqual(["Scenes"]);
    expect(navigation.getState().tabs.style.expandedGroups).toEqual(["Artists"]);
    expect(navigation.getState().tabs.prompt.selectedId).toBe("scene-a");
    expect(navigation.getState().tabs.style.selectedId).toBeNull();
  });

  it("preserves browse scroll while filtering and anchors the clicked result when filtering ends", () => {
    const api = navigation.getState();
    api.initialize("style", "artist-a", "Artists");
    api.rememberScroll("style", false, 850);
    api.setQuery("style", "artist-b");
    api.setFilterKey("style", "query:artist-b");
    api.rememberScroll("style", true, 30);
    expect(navigation.getState().tabs.style.scrollTop).toBe(850);
    expect(navigation.getState().tabs.style.selectedId).toBe("artist-a");
    api.select("style", "artist-b");
    api.setQuery("style", "");
    api.setFilterKey("style", "");
    const tab = navigation.getState().tabs.style;
    expect(tab.selectedId).toBe("artist-b");
    expect(tab.filterAnchorId).toBeNull();
    expect(tab.reveal).toMatchObject({ id: "artist-b", focus: false });
    expect(tab.scrollTop).toBe(850);
  });

  it("exiting a filter without a click restores browse navigation without requesting a reveal", () => {
    const api = navigation.getState();
    api.initialize("prompt", "scene-a");
    api.rememberScroll("prompt", false, 420);
    api.setFilterKey("prompt", "missing");
    api.rememberScroll("prompt", true, 0);
    api.setFilterKey("prompt", "");
    expect(navigation.getState().tabs.prompt).toMatchObject({ selectedId: "scene-a", scrollTop: 420, reveal: null });
  });

  it("clears pending filter anchors and reveals when deleting the current preset", () => {
    const api = navigation.getState();
    api.initialize("style", "artist-a");
    api.setFilterKey("style", "rating≥2");
    api.select("style", "artist-b", { reveal: true, focus: true });
    api.clearSelection("style");
    api.setFilterKey("style", "");
    expect(navigation.getState().tabs.style).toMatchObject({ initialized: true, selectedId: null, filterAnchorId: null, reveal: null });
  });

  it("keeps both tab selections and scroll offsets independent", () => {
    const api = navigation.getState();
    api.select("style", "artist-b");
    api.select("prompt", "scene-c");
    api.rememberScroll("style", false, 840);
    api.rememberScroll("prompt", false, 350);
    api.setQuery("style", "artist");
    api.setQuery("prompt", "scene");
    expect(navigation.getState().tabs.style).toMatchObject({ selectedId: "artist-b", scrollTop: 840, query: "artist" });
    expect(navigation.getState().tabs.prompt).toMatchObject({ selectedId: "scene-c", scrollTop: 350, query: "scene" });
  });

  it("ignores stale reveal completions after a newer navigation action", () => {
    const api = navigation.getState();
    api.select("style", "artist-b", { reveal: true });
    const firstVersion = navigation.getState().tabs.style.reveal!.version;
    api.requestReveal("style", "artist-b", true);
    const latest = navigation.getState().tabs.style.reveal;
    expect(latest!.version).toBeGreaterThan(firstVersion);
    api.finishReveal("style", firstVersion);
    expect(navigation.getState().tabs.style.reveal).toBe(latest);
    api.finishReveal("style", latest!.version);
    expect(navigation.getState().tabs.style.reveal).toBeNull();
    expect(navigation.getState().tabs.style.selectedId).toBe("artist-b");
  });

  it("resets only filtered scroll and expansion on new style criteria", () => {
    const api = navigation.getState();
    api.rememberScroll("style", false, 600);
    api.setFilterKey("style", "rating≥1");
    api.rememberScroll("style", true, 120);
    api.setFilteredGroupExpansion("style", { Artists: false });
    api.setExpandedGroups("style", ["Default", "Artists"]);
    api.setStyleFilters({ ratingFilter: "2" });
    api.setFilterKey("style", "rating≥2");
    expect(navigation.getState().tabs.style).toMatchObject({ scrollTop: 600, filteredScrollTop: 0 });
    expect(navigation.getState().tabs.style.filteredGroupExpansion).toEqual({});
    expect(navigation.getState().tabs.style.expandedGroups).toEqual(["Default", "Artists"]);
    api.setFilteredGroupExpansion("style", { Artists: false });
    api.setFilterKey("prompt", "scene");
    expect(navigation.getState().tabs.style.filteredGroupExpansion).toEqual({ Artists: false });
  });

  it("shares state without notifying subscribers for unchanged navigation", () => {
    const api = navigation.getState();
    api.initialize("style", "artist-a", "Artists");
    const state = navigation.getState();
    api.initialize("style", "artist-b", "Default");
    api.select("style", "artist-a");
    api.setQuery("style", "");
    api.setFilterKey("style", "");
    api.setExpandedGroups("style", previous => [...previous, "Artists"]);
    api.setFilteredGroupExpansion("style", {});
    api.setStyleFilters({ ratingFilter: "0" });
    api.rememberScroll("style", false, 0);
    expect(navigation.getState()).toBe(state);
  });
});
