/**
 * Canonical rendering styles for placed SFX assets (transparent PNG overlays
 * produced by the Riverflow SFX pipeline).
 *
 * This is the single source of truth shared by:
 *   - SFXAssetOverlay  (editor — adds drag chrome on top of the frame)
 *   - ExportOverlay    (export — renders the frame alone, no chrome)
 *
 * Keeping the geometry in one place is what guarantees the exported PNG
 * matches the editor pixel for pixel. Editor-only affordances (selection
 * outline, remove button, drag handle) must NEVER be added here.
 *
 * Asset coordinates are in natural image pixels — the same space as bubble
 * bboxes — so a `scale` of 1 maps directly onto the full-size page image.
 */

/**
 * Position/size frame for a placed SFX asset.
 *
 * @param {Object} asset  - { x, y, width, height, rotation?, opacity? }
 * @param {number} scale  - multiplier applied to all geometry (default 1)
 * @returns {Object} React style object
 */
export function getSfxAssetFrameStyle(asset, scale = 1) {
  return {
    position:  'absolute',
    left:      `${asset.x * scale}px`,
    top:       `${asset.y * scale}px`,
    width:     `${asset.width * scale}px`,
    height:    `${asset.height * scale}px`,
    opacity:   asset.opacity !== undefined ? asset.opacity : 1,
    // Only emit a transform when there is an actual rotation so the exported
    // DOM matches the editor's DOM exactly.
    transform: asset.rotation ? `rotate(${asset.rotation}deg)` : undefined,
    boxSizing: 'border-box',
  };
}

/**
 * Style for the <img> inside the frame. `objectFit: fill` is deliberate — the
 * asset is stretched to the frame the user positioned, so the exported result
 * matches whatever they see after dragging/resizing.
 *
 * @returns {Object} React style object
 */
export function getSfxAssetImageStyle() {
  return {
    width:         '100%',
    height:        '100%',
    display:       'block',
    objectFit:     'fill',
    pointerEvents: 'none',
  };
}
