import { authFetch, API_BASE } from '../auth/authApi.js';
import useStore from '../store.js';

class FontManagerService {
  constructor() {
    this.injectedFonts = new Set();
  }

  async loadFonts() {
    try {
      const response = await authFetch('/api/fonts');
      if (!response.ok) throw new Error('Failed to fetch fonts');
      
      const jsonResponse = await response.json();
      const fonts = jsonResponse.fonts || [];
      
      // Inject @font-face rules
      const styleEl = document.createElement('style');
      let cssRules = '';
      
      fonts.forEach(font => {
        if (!this.injectedFonts.has(font.name)) {
          // Construct full URL pointing to the backend
          const url = `${API_BASE}${font.url}`;
          
          cssRules += `
            @font-face {
              font-family: '${font.name}';
              src: url('${url}') format('${font.format}');
              font-display: swap;
            }
          `;
          this.injectedFonts.add(font.name);
        }
      });
      
      if (cssRules) {
        styleEl.textContent = cssRules;
        document.head.appendChild(styleEl);
      }
      
      useStore.getState().setSfxFonts(fonts);
    } catch (err) {
      console.error('[FontManager] Error initializing fonts:', err);
    }
  }
}

export const FontManager = new FontManagerService();
