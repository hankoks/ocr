import React, { useState, useRef, useEffect } from 'react';
import useStore from '../../store.js';

const SFX_ORANGE = '#ff6b2b';
const SFX_DIM    = 'rgba(255,107,43,0.15)';

// â”€â”€â”€ helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function RegionCard({ region, index, onRemove, onPaddingChange }) {
  return (
    <div style={{
      background: 'rgba(255,107,43,0.07)',
      border: `1px solid rgba(255,107,43,0.25)`,
      borderRadius: '8px', padding: '10px 12px',
      display: 'flex', flexDirection: 'column', gap: '6px',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 'bold', color: SFX_ORANGE, fontSize: '13px' }}>ðŸ”Š SFX #{index + 1}</span>
        <button onClick={() => onRemove(region.id)} title="Remove region"
          style={{ background: 'transparent', border: 'none', color: '#888', cursor: 'pointer', fontSize: '14px', padding: '2px 4px', borderRadius: '4px', lineHeight: 1 }}>âœ•</button>
      </div>
      <div style={{ fontSize: '11px', color: '#888', fontFamily: 'monospace' }}>
        x:{Math.round(region.x)} y:{Math.round(region.y)}&nbsp;{Math.round(region.width)}Ã—{Math.round(region.height)}px
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <label style={{ fontSize: '11px', color: '#aaa', whiteSpace: 'nowrap' }}>Padding:</label>
        <input type="range" min={0} max={60} step={5}
          value={region.padding ?? 20}
          onChange={e => onPaddingChange(region.id, Number(e.target.value))}
          style={{ flex: 1, accentColor: SFX_ORANGE }} />
        <span style={{ fontSize: '11px', color: '#bbb', minWidth: '28px', textAlign: 'right' }}>{region.padding ?? 20}px</span>
      </div>
    </div>
  );
}

function ProgressBar({ percent, message }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ fontSize: '12px', color: '#bbb' }}>{message || 'Processing...'}</div>
      <div style={{ height: '6px', background: '#222', borderRadius: '3px', overflow: 'hidden' }}>
        <div style={{
          height: '100%', width: `${percent || 0}%`,
          background: `linear-gradient(90deg, ${SFX_ORANGE}, #ffaa77)`,
          transition: 'width 0.4s ease', borderRadius: '3px',
        }} />
      </div>
    </div>
  );
}

function AssetPreviewCard({ asset, index }) {
  return (
    <div style={{
      background: '#111', border: '1px solid #2a2a2a',
      borderRadius: '8px', overflow: 'hidden', display: 'flex', flexDirection: 'column',
    }}>
      <div style={{
        background: 'repeating-conic-gradient(#1a1a1a 0% 25%, #0d0d0d 0% 50%) 0 0 / 12px 12px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        minHeight: '60px', maxHeight: '120px', overflow: 'hidden', padding: '6px',
      }}>
        <img src={asset.png} alt={`SFX ${index + 1}`}
          style={{ maxWidth: '100%', maxHeight: '108px', objectFit: 'contain', display: 'block' }} />
      </div>
      <div style={{ padding: '5px 8px', fontSize: '10px', color: '#666', fontFamily: 'monospace', borderTop: '1px solid #1a1a1a' }}>
        #{index + 1} â€” {asset.width}Ã—{asset.height}px at ({Math.round(asset.x)},{Math.round(asset.y)})
      </div>
    </div>
  );
}

// â”€â”€â”€ Upload drop zone for one chunk â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function ChunkUploadRow({ chunkIndex, uploadedPng, onFile, label }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (e) => onFile(chunkIndex, e.target.result);
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {label && <div style={{ fontSize: '11px', color: '#888' }}>{label}</div>}
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}
        style={{
          border: `1px dashed ${dragging ? SFX_ORANGE : uploadedPng ? '#00d4aa' : '#444'}`,
          borderRadius: '8px', padding: '12px', cursor: 'pointer', textAlign: 'center',
          background: dragging ? 'rgba(255,107,43,0.07)' : uploadedPng ? 'rgba(0,212,170,0.05)' : '#0f0f0f',
          transition: 'all 0.2s ease',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px',
        }}
      >
        {uploadedPng ? (
          <>
            <img src={uploadedPng} alt="Uploaded"
              style={{ maxHeight: '80px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px' }} />
            <span style={{ fontSize: '11px', color: '#00d4aa' }}>âœ… Uploaded â€” click to replace</span>
          </>
        ) : (
          <>
            <span style={{ fontSize: '22px' }}>â¬†ï¸</span>
            <span style={{ fontSize: '12px', color: '#888' }}>Drop translated PNG here or click to browse</span>
          </>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }} onChange={e => handleFile(e.target.files[0])} />
    </div>
  );
}

function StepBadge({ n, color = SFX_ORANGE, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#666' }}>
      <div style={{
        width: '18px', height: '18px', background: color, borderRadius: '50%',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '10px', fontWeight: 'bold', color: color === '#00d4aa' ? '#111' : '#fff', flexShrink: 0,
      }}>{n}</div>
      {children}
    </div>
  );
}

// â”€â”€â”€ Main panel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export default function SFXTranslatePanel() {
  const sfxRegions                  = useStore(s => s.sfxRegions);
  const sfxResult                   = useStore(s => s.sfxResult);
  const sfxError                    = useStore(s => s.sfxError);
  const sfxProgress                 = useStore(s => s.sfxProgress);
  const sfxAssets                   = useStore(s => s.sfxAssets);
  const sfxTemplates                = useStore(s => s.sfxTemplates);
  const removeSfxRegion             = useStore(s => s.removeSfxRegion);
  const clearSfxRegions             = useStore(s => s.clearSfxRegions);
  const updateSfxRegionPadding      = useStore(s => s.updateSfxRegionPadding);
  const runSfxTranslatePipeline     = useStore(s => s.runSfxTranslatePipeline);
  const buildSfxTemplates           = useStore(s => s.buildSfxTemplates);
  const processSfxUploadedTemplates = useStore(s => s.processSfxUploadedTemplates);
  const discardSfxTemplates         = useStore(s => s.discardSfxTemplates);
  const applySfxResult              = useStore(s => s.applySfxResult);
  const discardSfxResult            = useStore(s => s.discardSfxResult);
  const clearSfxAssets              = useStore(s => s.clearSfxAssets);
  const currentPageId               = useStore(s => s.currentPageId);
  const pipelineActiveJobId         = useStore(s => s.pipelineActiveJobId);

  const [uploadedPngs, setUploadedPngs] = useState({});

  const isRunning   = pipelineActiveJobId !== null;
  const pageRegions = sfxRegions.filter(r => !r.pageId || r.pageId === currentPageId);
  const pageAssets  = sfxAssets.filter(a => !a.pageId || a.pageId === currentPageId);

  const downloadChunk = (chunk, total) => {
    const a = document.createElement('a');
    a.href     = chunk.templatePng;
    a.download = total === 1
      ? `sfx_template_${currentPageId}.png`
      : `sfx_template_${currentPageId}_chunk${chunk.index + 1}.png`;
    a.click();
  };

  const handleDownloadAll = () =>
    sfxTemplates?.chunks?.forEach(c => downloadChunk(c, sfxTemplates.chunks.length));

  const handleUploadedFile = (chunkIndex, dataUrl) =>
    setUploadedPngs(prev => ({ ...prev, [chunkIndex]: dataUrl }));

  const handleProcess = () => {
    if (!sfxTemplates?.chunks) return;
    processSfxUploadedTemplates(
      sfxTemplates.chunks.map(c => ({ index: c.index, translatedPng: uploadedPngs[c.index] || null }))
    );
  };

  const handleDiscardTemplates = () => { discardSfxTemplates(); setUploadedPngs({}); };

  const allUploaded = sfxTemplates?.chunks?.every(c => !!uploadedPngs[c.index]) ?? false;

  // Auto-download the template PNG(s) as soon as they are ready.
  // We track the previous value so the effect fires exactly once per build,
  // not on every unrelated re-render.
  const prevTemplates = useRef(null);
  useEffect(() => {
    if (sfxTemplates && !prevTemplates.current) {
      sfxTemplates.chunks.forEach(c => downloadChunk(c, sfxTemplates.chunks.length));
    }
    prevTemplates.current = sfxTemplates;
  }, [sfxTemplates]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadAsset = (asset, i) => {
    const a = document.createElement('a');
    a.href     = asset.png;
    a.download = `sfx_asset_${i + 1}_${currentPageId}.png`;
    a.click();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', height: '100%', overflowY: 'auto' }}>

      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        paddingBottom: '10px', borderBottom: '1px solid #2a2a2a',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '18px' }}>ðŸ”Š</span>
          <span style={{ fontWeight: 'bold', fontSize: '14px', color: '#fff' }}>SFX Translation</span>
        </div>
        {pageRegions.length > 0 && !sfxTemplates && (
          <button onClick={clearSfxRegions} style={{
            background: 'transparent', border: '1px solid #444',
            color: '#888', cursor: 'pointer', fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
          }}>Clear all</button>
        )}
      </div>

      {/* Placed assets banner */}
      {pageAssets.length > 0 && !sfxResult && !sfxProgress && !sfxTemplates && (
        <div style={{
          background: 'rgba(0,212,170,0.08)', border: '1px solid rgba(0,212,170,0.25)',
          borderRadius: '8px', padding: '10px 12px',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
        }}>
          <span style={{ fontSize: '12px', color: '#00d4aa' }}>
            âœ… {pageAssets.length} asset{pageAssets.length !== 1 ? 's' : ''} placed on page
          </span>
          <button onClick={clearSfxAssets} style={{
            background: 'transparent', border: '1px solid rgba(255,60,60,0.3)',
            color: '#ff6060', cursor: 'pointer', fontSize: '11px', padding: '3px 8px', borderRadius: '4px',
          }}>Clear assets</button>
        </div>
      )}

      {/* â•â•â•â• PHASE 1 â€” Region cards + Generate button â•â•â•â• */}
      {!sfxTemplates && !sfxResult && (
        <>
          {pageRegions.length === 0 && (
            <div style={{
              background: SFX_DIM, border: `1px dashed rgba(255,107,43,0.3)`,
              borderRadius: '8px', padding: '16px', textAlign: 'center',
              color: '#aaa', fontSize: '13px', lineHeight: '1.6',
            }}>
              <div style={{ fontSize: '28px', marginBottom: '8px' }}>ðŸ”Š</div>
              Draw rectangles directly on the canvas over sound effects.<br/>
              Each selection will appear here as a region card.
            </div>
          )}

          {pageRegions.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '12px', color: '#888', marginBottom: '2px' }}>
                {pageRegions.length} region{pageRegions.length > 1 ? 's' : ''} selected
              </div>
              {pageRegions.map((region, i) => (
                <RegionCard key={region.id} region={region} index={i}
                  onRemove={removeSfxRegion} onPaddingChange={updateSfxRegionPadding} />
              ))}
            </div>
          )}

          {sfxProgress && <ProgressBar percent={sfxProgress.percent} message={sfxProgress.message} />}

          {sfxError && (
            <div style={{
              background: 'rgba(255,60,60,0.1)', border: '1px solid rgba(255,60,60,0.3)',
              borderRadius: '8px', padding: '12px', color: '#ff6060', fontSize: '12px', lineHeight: '1.5',
            }}>
              <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>âš  Error</div>
              <div style={{ opacity: 0.85 }}>{sfxError}</div>
              <button onClick={() => buildSfxTemplates()} disabled={isRunning} style={{
                marginTop: '10px', background: SFX_ORANGE, border: 'none',
                color: '#fff', borderRadius: '6px', padding: '6px 14px',
                cursor: 'pointer', fontSize: '12px', fontWeight: 'bold',
              }}>Retry</button>
            </div>
          )}

          {pageRegions.length > 0 && !sfxProgress && (
            <>
              <StepBadge n="1">Generate the template PNG â€” no API call is made</StepBadge>
              <button
                id="sfx-generate-template-btn"
                onClick={() => buildSfxTemplates()}
                disabled={isRunning}
                style={{
                  background: isRunning ? '#333' : `linear-gradient(135deg, ${SFX_ORANGE}, #ff8c50)`,
                  border: 'none', color: isRunning ? '#666' : '#fff', borderRadius: '8px',
                  padding: '12px', cursor: isRunning ? 'not-allowed' : 'pointer',
                  fontWeight: 'bold', fontSize: '14px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  transition: 'all 0.2s ease',
                  boxShadow: isRunning ? 'none' : '0 2px 12px rgba(255,107,43,0.3)',
                }}
              >
                {isRunning ? 'â³ Buildingâ€¦' : 'ðŸ“¥ Generate & Download Template'}
              </button>

              {/* Divider between the manual route above and the automatic one below */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: '10px',
                color: '#555', fontSize: '11px', margin: '2px 0',
              }}>
                <div style={{ flex: 1, height: '1px', background: '#2a2a2a' }} />
                or
                <div style={{ flex: 1, height: '1px', background: '#2a2a2a' }} />
              </div>

              {/* Automatic path. Labels here are ASCII on purpose: the rest of
                  this file carries mis-encoded literals, and new text should
                  render correctly rather than match the damage. */}
              <StepBadge n="A" color="#7c5cff">
                Translate automatically - sends the template to Riverflow (uses API credit)
              </StepBadge>
              <button
                id="sfx-auto-translate-btn"
                onClick={() => runSfxTranslatePipeline()}
                disabled={isRunning}
                title="Build the template, send it to Sourceful Riverflow V2.5 Pro, and slice the result automatically"
                style={{
                  background: isRunning ? '#333' : 'linear-gradient(135deg, #7c5cff, #a06bff)',
                  border: 'none', color: isRunning ? '#666' : '#fff', borderRadius: '8px',
                  padding: '12px', cursor: isRunning ? 'not-allowed' : 'pointer',
                  fontWeight: 'bold', fontSize: '14px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  transition: 'all 0.2s ease',
                  boxShadow: isRunning ? 'none' : '0 2px 12px rgba(124,92,255,0.3)',
                }}
              >
                {isRunning ? 'Translating...' : 'Auto-Translate with Riverflow'}
              </button>
            </>
          )}
        </>
      )}

      {/* â•â•â•â• PHASE 2 â€” Upload translated template â•â•â•â• */}
      {sfxTemplates && !sfxResult && (
        <>
          {/* Ready card */}
          <div style={{
            background: 'rgba(255,107,43,0.08)', border: '1px solid rgba(255,107,43,0.3)',
            borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <span style={{ fontWeight: 'bold', color: SFX_ORANGE, fontSize: '13px' }}>ðŸ“¥ Template ready</span>
              <button onClick={handleDiscardTemplates} style={{
                background: 'transparent', border: '1px solid #444', color: '#888',
                cursor: 'pointer', fontSize: '11px', padding: '2px 7px', borderRadius: '4px',
              }} title="Discard and start over">âœ• Discard</button>
            </div>
            <div style={{ fontSize: '11px', color: '#aaa', lineHeight: '1.5' }}>
              {sfxTemplates.chunks.length === 1
                ? 'Template PNG auto-downloaded.'
                : `${sfxTemplates.chunks.length} template PNGs auto-downloaded.`}
              {' '}Translate externally, then upload the result below.
            </div>
            {sfxTemplates.chunks.length === 1 ? (
              <button onClick={handleDownloadAll} style={{
                background: '#1a1a1a', border: '1px solid #444', color: '#bbb',
                borderRadius: '6px', padding: '7px 12px', cursor: 'pointer', fontSize: '12px',
                display: 'flex', alignItems: 'center', gap: '6px',
              }}>â¬‡ Re-download template</button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {sfxTemplates.chunks.map(c => (
                  <button key={c.index}
                    onClick={() => downloadChunk(c, sfxTemplates.chunks.length)}
                    style={{
                      background: '#1a1a1a', border: '1px solid #444', color: '#bbb',
                      borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', fontSize: '11px',
                      display: 'flex', alignItems: 'center', gap: '6px',
                    }}>â¬‡ Re-download chunk {c.index + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

          <StepBadge n="2" color="#00d4aa">
            Upload your translated template{sfxTemplates.chunks.length > 1 ? 's' : ''}
          </StepBadge>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {sfxTemplates.chunks.map(c => (
              <ChunkUploadRow
                key={c.index}
                chunkIndex={c.index}
                uploadedPng={uploadedPngs[c.index] || null}
                onFile={handleUploadedFile}
                label={sfxTemplates.chunks.length > 1 ? `Chunk ${c.index + 1} of ${sfxTemplates.chunks.length}` : null}
              />
            ))}
          </div>

          {sfxProgress && <ProgressBar percent={sfxProgress.percent} message={sfxProgress.message} />}

          {sfxError && (
            <div style={{
              background: 'rgba(255,60,60,0.1)', border: '1px solid rgba(255,60,60,0.3)',
              borderRadius: '8px', padding: '12px', color: '#ff6060', fontSize: '12px', lineHeight: '1.5',
            }}>
              <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>âš  Error</div>
              <div style={{ opacity: 0.85 }}>{sfxError}</div>
            </div>
          )}

          {!sfxProgress && (
            <button
              id="sfx-process-upload-btn"
              onClick={handleProcess}
              disabled={!allUploaded || isRunning}
              style={{
                background: (!allUploaded || isRunning) ? '#222' : 'linear-gradient(135deg, #00d4aa, #00a880)',
                border: (!allUploaded || isRunning) ? '1px solid #333' : 'none',
                color: (!allUploaded || isRunning) ? '#555' : '#111',
                borderRadius: '8px', padding: '12px',
                cursor: (!allUploaded || isRunning) ? 'not-allowed' : 'pointer',
                fontWeight: 'bold', fontSize: '14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                transition: 'all 0.2s ease',
                boxShadow: (!allUploaded || isRunning) ? 'none' : '0 2px 12px rgba(0,212,170,0.3)',
              }}
            >
              {isRunning ? 'â³ Processingâ€¦'
                : allUploaded ? 'âœ‚ï¸ Process Uploaded Template'
                : `â¬†ï¸ Upload ${sfxTemplates.chunks.length > 1 ? 'all templates' : 'the template'} above first`}
            </button>
          )}
        </>
      )}

      {/* â•â•â•â• RESULT â€” identical to original â•â•â•â• */}
      {sfxResult && sfxResult.sfx && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#00d4aa', fontWeight: 'bold', fontSize: '13px' }}>
            âœ… {sfxResult.sfxCount} translated SFX asset{sfxResult.sfxCount !== 1 ? 's' : ''} ready
          </div>
          <div style={{
            background: 'rgba(255,107,43,0.08)', border: '1px solid rgba(255,107,43,0.2)',
            borderRadius: '6px', padding: '8px 10px', fontSize: '11px', color: '#aaa', lineHeight: '1.5',
          }}>
            ðŸ–¼ Each SFX is a transparent PNG.<br/>
            Click <strong style={{ color: '#fff' }}>Place on Page</strong> to add all assets as draggable overlays.
          </div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: sfxResult.sfx.length === 1 ? '1fr' : '1fr 1fr',
            gap: '8px',
          }}>
            {sfxResult.sfx.map((asset, i) => (
              <div key={asset.id} style={{ position: 'relative' }}>
                <AssetPreviewCard asset={asset} index={i} />
                <button onClick={() => handleDownloadAsset(asset, i)} title="Download this SFX PNG"
                  style={{
                    position: 'absolute', bottom: '26px', right: '4px',
                    background: 'rgba(0,0,0,0.7)', border: '1px solid #444',
                    color: '#aaa', borderRadius: '4px', padding: '2px 5px',
                    fontSize: '10px', cursor: 'pointer', lineHeight: '1.4',
                  }}>â¬‡</button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
            <button onClick={applySfxResult} style={{
              flex: 2, background: '#00d4aa', border: 'none', color: '#111',
              borderRadius: '6px', padding: '10px', cursor: 'pointer',
              fontWeight: 'bold', fontSize: '13px',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
              transition: 'all 0.2s ease',
            }}>ðŸ–¼ Place on Page</button>
            <button onClick={discardSfxResult} style={{
              flex: 1, background: '#222', border: '1px solid #444', color: '#aaa',
              borderRadius: '6px', padding: '10px', cursor: 'pointer',
              fontSize: '13px', transition: 'all 0.2s ease',
            }}>Discard</button>
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={{
        marginTop: 'auto', fontSize: '11px', color: '#555', lineHeight: '1.5',
        borderTop: '1px solid #1e1e1e', paddingTop: '10px',
      }}>
        ðŸ’¡ Step 1 â€” Draw rectangles â†’ Generate &amp; Download Template.<br/>
        Step 2 â€” Upload translated PNG â†’ Process â†’ Place on Page.<br/>
        Steps 1-2 make no API call. Auto-Translate does, and uses API credit.
      </div>
    </div>
  );
}
