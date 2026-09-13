import { expect, it } from "vitest";
import { adjacentPreviewImage, movePreviewImage } from "./image-order";
it("moves reversed preview positions while keeping the session list in reverse display order", () => {
  const list = ["1.png", "2.png", "10.png"];
  const moved = movePreviewImage(list, 0, 2);
  expect([...moved].reverse()).toEqual(["2.png", "1.png", "10.png"]);
  expect(movePreviewImage(moved, 2, 0)).toEqual(list);
  expect(list).toEqual(["1.png", "2.png", "10.png"]);
  expect(movePreviewImage(list, -1, 0)).toBe(list);
  expect(movePreviewImage(list, 0, 3)).toBe(list);
});

it("moves right and left in thumbnail display order regardless of focus", () => {
  const list = ["57", "58", "59", "60", "61"].map((id) => ({ id }));
  expect(adjacentPreviewImage(list, "60", 1)?.id).toBe("59");
  expect(adjacentPreviewImage(list, "60", -1)?.id).toBe("61");
  const afterRight = adjacentPreviewImage(list, "60", 1);
  expect(adjacentPreviewImage(list, afterRight?.id, 1)?.id).toBe("58");
  expect(adjacentPreviewImage(list, afterRight?.id, -1)?.id).toBe("60");
});

it("stops at either edge and uses the first displayed image when nothing is selected", () => {
  const list = [{ id: "57" }, { id: "58" }, { id: "59" }];
  expect(adjacentPreviewImage(list, "59", -1)).toBeUndefined();
  expect(adjacentPreviewImage(list, "57", 1)).toBeUndefined();
  expect(adjacentPreviewImage(list, undefined, 1)?.id).toBe("59");
  expect(adjacentPreviewImage([], undefined, 1)).toBeUndefined();
});

it("follows the current thumbnail order after dragging an image", () => {
  const list = [{ id: "57" }, { id: "58" }, { id: "59" }];
  const reordered = movePreviewImage(list, 0, 2);
  expect(reordered.map((image) => image.id).reverse()).toEqual(["58", "57", "59"]);
  expect(adjacentPreviewImage(reordered, "57", 1)?.id).toBe("59");
  expect(adjacentPreviewImage(reordered, "57", -1)?.id).toBe("58");
});
