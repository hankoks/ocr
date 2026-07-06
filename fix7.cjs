const fs = require('fs');

let projectSidebar = fs.readFileSync('src/components/workspace/ProjectSidebar.jsx', 'utf8');
projectSidebar = projectSidebar.replace(/\r\n/g, '\n');

// 1. Add import for TextPropertiesPanel
if (!projectSidebar.includes('TextPropertiesPanel')) {
  projectSidebar = projectSidebar.replace(
    "import useStore from '../../store.js';",
    "import useStore from '../../store.js';\nimport TextPropertiesPanel from '../workflow/TextPropertiesPanel.jsx';"
  );
}

// 2. Add useEffect to React imports
if (!projectSidebar.includes('useEffect')) {
  projectSidebar = projectSidebar.replace(
    "import React, { useState, useRef } from 'react';",
    "import React, { useState, useRef, useEffect } from 'react';"
  );
}

// 3. Add state and effect
const stateToAdd = `  const [sidebarView, setSidebarView] = useState('pages');
  const selectedBubbleId = useStore(state => state.selectedBubbleId);

  useEffect(() => {
    if (selectedBubbleId) setSidebarView('bubbles');
  }, [selectedBubbleId]);`;

if (!projectSidebar.includes('const [sidebarView, setSidebarView]')) {
  projectSidebar = projectSidebar.replace(
    "const [isAddingPage, setIsAddingPage] = useState(false);",
    "const [isAddingPage, setIsAddingPage] = useState(false);\n" + stateToAdd
  );
}

// 4. Replace the Pages List section
const targetPagesList = `      {/* Pages List */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#888', textTransform: 'uppercase', letterSpacing: '1px' }}>
            Pages
          </div>
          <button 
            onClick={handleAddPage} 
            disabled={isAddingPage}
            className="btn-primary" 
            style={{ padding: '4px 8px', fontSize: '12px' }}
          >
            + Add Page
          </button>
          
          <input 
            type="file" 
            accept="image/*" 
            ref={fileInputRef} 
            style={{ display: 'none' }} 
            onChange={handleFileUpload} 
          />
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>`;

const replacementPagesList = `      {/* Left Sidebar View Toggle & Pages List */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', padding: '2px', gap: '2px' }}>
          <button 
            onClick={() => setSidebarView('pages')}
            style={{ 
              padding: '6px 12px', fontSize: '12px', borderRadius: '4px', border: 'none', cursor: 'pointer',
              background: sidebarView === 'pages' ? 'rgba(255,255,255,0.1)' : 'transparent',
              color: sidebarView === 'pages' ? '#fff' : '#888',
              display: 'flex', alignItems: 'center', gap: '6px', fontWeight: sidebarView === 'pages' ? 'bold' : 'normal',
              transition: 'all 0.2s'
            }}
          >
            📄 Pages
          </button>
          <button 
            onClick={() => setSidebarView('bubbles')}
            style={{ 
              padding: '6px 12px', fontSize: '12px', borderRadius: '4px', border: 'none', cursor: 'pointer',
              background: sidebarView === 'bubbles' ? 'rgba(255,255,255,0.1)' : 'transparent',
              color: sidebarView === 'bubbles' ? '#fff' : '#888',
              display: 'flex', alignItems: 'center', gap: '6px', fontWeight: sidebarView === 'bubbles' ? 'bold' : 'normal',
              transition: 'all 0.2s'
            }}
          >
            🫧 Bubbles
          </button>
        </div>
        
        {sidebarView === 'pages' && (
          <button 
            onClick={handleAddPage} 
            disabled={isAddingPage}
            className="btn-primary" 
            style={{ padding: '4px 8px', fontSize: '12px' }}
          >
            + Add Page
          </button>
        )}
        
        <input 
          type="file" 
          accept="image/*" 
          ref={fileInputRef} 
          style={{ display: 'none' }} 
          onChange={handleFileUpload} 
        />
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {sidebarView === 'pages' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>`;

if (projectSidebar.includes('          <div style={{ fontSize: \'12px\', fontWeight: \'bold\', color: \'#888\', textTransform: \'uppercase\', letterSpacing: \'1px\' }}>\n            Pages\n          </div>')) {
  projectSidebar = projectSidebar.replace(targetPagesList, replacementPagesList);
}

// 5. Close the ternary operator at the end
const targetEnd = `              </div>
            );
          })}
        </div>
      </div>
      
    </div>
  );
}`;

const replacementEnd = `              </div>
            );
          })}
        </div>
        ) : (
          <div style={{ margin: '-16px', padding: '16px', height: '100%' }}>
            <TextPropertiesPanel />
          </div>
        )}
      </div>
      
    </div>
  );
}`;

if (projectSidebar.includes('            );\n          })}\n        </div>\n      </div>')) {
  projectSidebar = projectSidebar.replace(targetEnd, replacementEnd);
}

fs.writeFileSync('src/components/workspace/ProjectSidebar.jsx', projectSidebar, 'utf8');

// Modify ReactApp.jsx to always render ProjectSidebar
let reactApp = fs.readFileSync('src/ReactApp.jsx', 'utf8');
reactApp = reactApp.replace(/\r\n/g, '\n');

if (reactApp.includes('{selectedBubbleId ? <TextPropertiesPanel /> : <ProjectSidebar />}')) {
  reactApp = reactApp.replace(
    '{selectedBubbleId ? <TextPropertiesPanel /> : <ProjectSidebar />}',
    '<ProjectSidebar />'
  );
  fs.writeFileSync('src/ReactApp.jsx', reactApp, 'utf8');
}

console.log('Fixed ProjectSidebar and ReactApp');
