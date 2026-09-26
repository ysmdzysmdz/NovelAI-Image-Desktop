import { describe, expect, it } from 'vitest';
import { zoomImageAt, type ImageView } from './image-zoom';

describe('image zoom', () => {
  it.each([{ x: 240, y: 160 }, { x: 400, y: 790 }])('keeps the cursor anchored when zooming in at $x, $y', anchor => {
    let view: ImageView = { zoom: 1, pan: { x: 0, y: 0 } };
    for (let i = 0; i < 18; i++) {
      view = zoomImageAt(view, anchor, 1.16);
      expect(anchor.x * view.zoom + view.pan.x).toBeCloseTo(anchor.x, 10);
      expect(anchor.y * view.zoom + view.pan.y).toBeCloseTo(anchor.y, 10);
    }
    expect(view.zoom).toBe(8);
  });

  it.each([{ x: -450, y: -1200 }, { x: 70, y: -530 }])('returns pan $x, $y proportionally to fit regardless of cursor position', pan => {
    const initial = { zoom: 4, pan };
    let view = initial;
    for (let i = 0; i < 20; i++) {
      const previous = view;
      view = zoomImageAt(view, { x: i * 73, y: 800 - i * 51 }, 1 / 1.16);
      const otherCursor = zoomImageAt(previous, { x: -1000, y: 2000 }, 1 / 1.16);
      expect(view).toEqual(otherCursor);
      const remaining = (view.zoom - 1) / (initial.zoom - 1);
      expect(view.pan.x).toBeCloseTo(initial.pan.x * remaining, 10);
      expect(view.pan.y).toBeCloseTo(initial.pan.y * remaining, 10);
      expect(Math.abs(view.pan.x)).toBeLessThanOrEqual(Math.abs(previous.pan.x));
      expect(Math.abs(view.pan.y)).toBeLessThanOrEqual(Math.abs(previous.pan.y));
    }
    expect(view).toEqual({ zoom: 1, pan: { x: 0, y: 0 } });
  });

  it('keeps the new cursor anchored when reversing from zoom-out to zoom-in', () => {
    const view = zoomImageAt({ zoom: 4, pan: { x: -500, y: -1200 } }, { x: 0, y: 0 }, 1 / 1.16);
    const anchor = { x: 300, y: 700 };
    const point = { x: (anchor.x - view.pan.x) / view.zoom, y: (anchor.y - view.pan.y) / view.zoom };
    const next = zoomImageAt(view, anchor, 1.16);
    expect(point.x * next.zoom + next.pan.x).toBeCloseTo(anchor.x, 10);
    expect(point.y * next.zoom + next.pan.y).toBeCloseTo(anchor.y, 10);
  });

  it('lands exactly at fit when the final step crosses the minimum', () => {
    expect(zoomImageAt({ zoom: 1.01, pan: { x: -3, y: 5 } }, { x: 100, y: 700 }, 1 / 1.16))
      .toEqual({ zoom: 1, pan: { x: 0, y: 0 } });
  });
});
