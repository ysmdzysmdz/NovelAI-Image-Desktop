import { expect, it } from "vitest";
import { trackInpaintExport, waitForInpaintExport } from "./inpaint-export";

it("waits for a newer stroke queued while the previous export finishes", async () => {
  let firstDone!: () => void;
  let secondDone!: () => void;
  const first = new Promise<void>(resolve => { firstDone = resolve; });
  const second = new Promise<void>(resolve => { secondDone = resolve; });
  trackInpaintExport(first);
  let finished = false;
  const wait = waitForInpaintExport().then(() => { finished = true; });
  trackInpaintExport(second);
  firstDone();
  await Promise.resolve();
  await Promise.resolve();
  expect(finished).toBe(false);
  secondDone();
  await wait;
  expect(finished).toBe(true);
  await waitForInpaintExport();
});
