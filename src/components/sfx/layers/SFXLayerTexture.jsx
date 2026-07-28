import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

const Defs = React.memo(({ id, texture }) => {
  if (!texture || texture.type === 'none') return null;

  return (
    <filter id={`texture-${id}`} x="0%" y="0%" width="100%" height="100%">
      {texture.type === 'noise' && (
        <>
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0, 0 1 0 0 0, 0 0 1 0 0, 0 0 0 0.3 0" in="noise" result="coloredNoise" />
          <feComposite operator="in" in="coloredNoise" in2="SourceAlpha" result="texturedAlpha" />
        </>
      )}
      {/* Additional texture types (halftone, comic-print) can be added here in the future */}
    </filter>
  );
});

const SFXLayerTexture = React.memo(({ id, textProps, texture }) => {
  if (!texture || texture.type === 'none') return null;

  return (
    <SFXTextNode 
      textProps={textProps}
      fill="#000" // To generate SourceAlpha
      stroke="none"
      filter={getSvgUrl(`texture-${id}`)}
      opacity={texture.opacity ?? 0.2}
    />
  );
});

SFXLayerTexture.Defs = Defs;
export default SFXLayerTexture;
