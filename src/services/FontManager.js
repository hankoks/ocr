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
        // Construct full URL pointing to the backend
        const url = `${API_BASE}${font.url}`;
        const weight = font.weight || 'normal';
        const style = font.style || 'normal';

        // A font is registered under its real family name *and* any legacy
        // filename-derived alias, so bubbles saved under either name resolve to
        // the same file instead of silently falling back to a system font.
        const families = [font.family || font.name, ...(font.aliases || [])];

        families.forEach(family => {
          if (!family) return;
          // Key by family+weight+style: a family legitimately has several faces.
          const key = `${family}|${weight}|${style}`;
          if (this.injectedFonts.has(key)) return;

          cssRules += `
            @font-face {
              font-family: '${family.replace(/'/g, "\\'")}';
              src: url('${url}') format('${font.format}');
              font-weight: ${weight};
              font-style: ${style};
              font-display: block;
            }
          `;
          this.injectedFonts.add(key);
        });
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
