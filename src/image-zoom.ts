export type ImageView = { zoom: number; pan: { x: number; y: number } };

// Anchor is relative to the untransformed image's top-left corner.
export function zoomImageAt(view: ImageView, anchor: { x: number; y: number }, factor: number): ImageView {
  const zoom = Math.min(8, Math.max(1, view.zoom * factor));
  if (zoom === view.zoom) return view;
  if (zoom < view.zoom) {
    // Return position and size together along a straight path to the fitted view.
    // This also works after dragging or changing the zoom-in anchor.
    const remaining = (zoom - 1) / (view.zoom - 1);
    return {
      zoom,
      pan: zoom === 1 ? { x: 0, y: 0 } : {
        x: view.pan.x * remaining,
        y: view.pan.y * remaining,
      },
    };
  }
  const ratio = zoom / view.zoom;
  // Only zooming in follows the cursor.
  return {
    zoom,
    pan: {
      x: anchor.x - (anchor.x - view.pan.x) * ratio,
      y: anchor.y - (anchor.y - view.pan.y) * ratio,
    },
  };
}
