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
 * Two different scales are in play and must not be confused:
 *   renderScale — how big the PAGE is being drawn (export at half size, etc.).
 *                 Multiplies position and size.
 *   asset.scale — the user's own resize multiplier on this one asset, applied
 *                 as a transform about the centre so it does not move the
 *                 asset's anchor point.
 *
 * @param {Object} asset       - { x, y, width, height, rotation?, scale?, zIndex?, opacity? }
 * @param {number} renderScale - multiplier applied to all geometry (default 1)
 * @returns {Object} React style object
 */
export function getSfxAssetFrameStyle(asset, renderScale = 1) {
  const rotation   = asset.rotation || 0;
  const assetScale = asset.scale ?? 1;

  // Only emit a transform when there is something to transform, so the exported
  // DOM matches the editor's DOM exactly for untouched assets.
  const transforms = [];
  if (rotation)         transforms.push(`rotate(${rotation}deg)`);
  if (assetScale !== 1) transforms.push(`scale(${assetScale})`);

  return {
    position:  'absolute',
    left:      `${asset.x * renderScale}px`,
    top:       `${asset.y * renderScale}px`,
    width:     `${asset.width * renderScale}px`,
    height:    `${asset.height * renderScale}px`,
    opacity:   asset.opacity !== undefined ? asset.opacity : 1,
    transform:       transforms.length ? transforms.join(' ') : undefined,
    transformOrigin: transforms.length ? 'center center'      : undefined,
    // Layer order. Undefined (not 0) when unset, so assets without an explicit
    // zIndex keep falling back to document order instead of being pinned below
    // ones that have it.
    zIndex:    asset.zIndex ?? undefined,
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
