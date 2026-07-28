import React from 'react';

const Defs = React.memo(({ id, warp }) => {
  if (!warp || warp.type === 'none' || warp.intensity === 0) return null;

  return (
    <filter id={`warp-${id}`} x="-20%" y="-20%" width="140%" height="140%">
      {warp.type === 'wave' && (
        <>
          <feTurbulence type="fractalNoise" baseFrequency="0.05 0.1" numOctaves="1" result="warpNoise" />
          <feDisplacementMap in="SourceGraphic" in2="warpNoise" scale={warp.intensity} xChannelSelector="R" yChannelSelector="G" />
        </>
      )}
      
      {warp.type === 'flag' && (
        <>
          <feTurbulence type="fractalNoise" baseFrequency="0.01 0.1" numOctaves="1" result="warpNoise" />
          <feDisplacementMap in="SourceGraphic" in2="warpNoise" scale={warp.intensity} xChannelSelector="R" yChannelSelector="G" />
        </>
      )}

      {warp.type === 'bulge' && (
        <>
          {/* A true radial bulge is difficult with pure feTurbulence, but we can approximate it or use it as a placeholder for a true displacement map image */}
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="1" result="warpNoise" />
          <feDisplacementMap in="SourceGraphic" in2="warpNoise" scale={warp.intensity} xChannelSelector="R" yChannelSelector="R" />
        </>
      )}
    </filter>
  );
});

const SFXWarp = { Defs };
export default SFXWarp;
