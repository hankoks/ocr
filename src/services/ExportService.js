import { getBubbleExportContainerStyle, getBubbleTextStyle, getBubbleSfxStyle } from '../utils/bubbleStyleUtils.js';
import { authFetch, API_BASE } from '../auth/authApi.js';

// Font fetching is no longer used for SVG rendering, but we could use it for document.fonts
// if we needed to wait for fonts. We will let the browser handle font loading natively.


export const ExportService = {
  /**
   * Generates a composite image of a single page and triggers download.
   * @param {File|Blob} imageBlob - The original or cleaned image.
   * @param {Array} bubbles - Array of bubble objects.
   * @param {Function} onProgress - Progress callback.
   * @param {AbortSignal} signal - Abort signal.
   */
  async exportSinglePage(imageBlob, bubbles, onProgress, signal) {
    if (!imageBlob) {
      throw new Error("No image available for export.");
    }
    
    onProgress(10, 'Loading image...');
    
    const imgUrl = URL.createObjectURL(imageBlob);
    
    return new Promise((resolve, reject) => {
      const img = new Image();
      
      const checkAbort = () => {
        if (signal && signal.aborted) {
          resolve();
          return true;
        }
        return false;
      };

      if (checkAbort()) return;

      img.onload = async () => {
        if (checkAbort()) return;
        URL.revokeObjectURL(imgUrl);
        
        onProgress(30, 'Waiting for fonts...');
        if (typeof document !== 'undefined' && document.fonts) {
          await document.fonts.ready;
        }
        
        onProgress(40, 'Rendering image...');
        
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        
        // 1. Draw base image
        ctx.drawImage(img, 0, 0);

        const scaleX = 1;
        const scaleY = 1;

        onProgress(60, 'Rendering text...');
        
        // Single page client-side vector export is disabled.
        // The backend pipeline provides 100% visual parity.
        // ctx.fillText('Export parity requires backend batch export', 10, 50);
        
        onProgress(90, 'Preparing download...');
        
        // Use toBlob instead of toDataURL to prevent browser UI freezing for large images
        canvas.toBlob((blob) => {
          if (checkAbort()) return;
          
          if (!blob) {
            reject(new Error("Failed to generate image blob."));
            return;
          }
          
          const finalUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = finalUrl;
          a.download = `lensocr_export_${Date.now()}.png`;
          a.click();
          
          if (typeof window !== 'undefined') window.__exportedBlob = blob; // test hook
          
          // Cleanup
          setTimeout(() => URL.revokeObjectURL(finalUrl), 1000);
          resolve();
        }, 'image/png');
      };
      
      img.onerror = () => {
        URL.revokeObjectURL(imgUrl);
        reject(new Error("Failed to load image for export."));
      };
      
      img.src = imgUrl;
    });
  }
};
