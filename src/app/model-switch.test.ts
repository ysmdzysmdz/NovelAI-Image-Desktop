import { beforeEach, expect, it } from "vitest";
import { useAppStore } from "./store";
import { NAI_MODELS, isNAIMediumModel } from "../shared/types";

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

it("restores 28 steps when leaving Medium for any other selectable model", () => {
  for (const model of NAI_MODELS.filter(model => !isNAIMediumModel(model.value))) {
    useAppStore.getState().setParam("model", "nai-diffusion-5-full-medium");
    expect(useAppStore.getState().params.steps).toBe(14);
    useAppStore.getState().setParam("model", model.value);
    expect(useAppStore.getState().params.steps).toBe(28);
  }
});

it("preserves user steps between non-Medium models and keeps Medium at 14", () => {
  useAppStore.getState().setParam("model", "nai-diffusion-5-full");
  useAppStore.getState().setParam("steps", 35);
  useAppStore.getState().setParam("model", "nai-diffusion-4-5-full");
  expect(useAppStore.getState().params.steps).toBe(35);
  useAppStore.getState().setParam("model", "nai-diffusion-5-full-medium");
  useAppStore.getState().setParam("model", "nai-diffusion-5-full-medium");
  expect(useAppStore.getState().params.steps).toBe(14);
});
