import { authFetch } from '../auth/authApi.js';
import { getSocket } from '../auth/socketClient.js';

export const OcrService = {
  
  /**
   * Helper to convert File to Data URL, similar to the main.js logic.
   */
  async fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  /**
   * Run Grok Vision OCR
   * @param {File} file 
   * @param {Function} onProgress 
   * @returns {Object} { bubbles, fullText }
   */
  async runGrokOCR(file, onProgress, signal, projectId = null) {
    onProgress(10, 'Uploading image to background queue...');
    
    // Convert to data URL
    const imageDataUrl = await this.fileToDataUrl(file);

    // Step 1: Dispatch to Background Job Queue
    const dispatchRes = await authFetch('/api/v2/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        type: 'ocr',
        projectId,
        payload: { image: imageDataUrl }
      })
    });
    
    if (!dispatchRes.ok) {
      const err = await dispatchRes.json().catch(()=>({}));
      throw new Error(err.error || 'Failed to dispatch OCR job');
    }
    
    const { data: { jobId } } = await dispatchRes.json();

    // Step 2: Listen for completion via Socket.IO with REST fallback
    let regions = [];
    
    await new Promise((resolve, reject) => {
      const socket = getSocket();
      let fallbackInterval;

      const cleanup = () => {
        clearInterval(fallbackInterval);
        if (socket) {
          socket.off('job:progress', onJobProgress);
          socket.off('job:completed', onJobCompleted);
          socket.off('job:failed', onJobFailed);
          socket.off('job:cancelled', onJobCancelled);
        }
      };

      const handleSignal = () => {
        if (signal && signal.aborted) {
          cleanup();
          authFetch(`/api/v2/jobs/${jobId}/cancel`, { method: 'POST' }).catch(console.error);
          reject(new Error('OCR job was aborted by user'));
        }
      };

      if (signal) {
        signal.addEventListener('abort', handleSignal);
      }

      // Socket Listeners
      const onJobProgress = (data) => {
        if (data.jobId === jobId || data.id === jobId) {
          if (data.progressMessage) onProgress(data.progress, data.progressMessage);
        }
      };
      
      const onJobCompleted = (data) => {
        const id = data.jobId || data.id;
        if (id === jobId) {
          regions = data.result?.regions || data.result || [];
          cleanup();
          resolve();
        }
      };
      
      const onJobFailed = (data) => {
        const id = data.jobId || data.id;
        if (id === jobId && data.status === 'failed') {
          cleanup();
          reject(new Error(data.error || 'OCR job failed'));
        } else if (id === jobId && data.status === 'pending') {
          onProgress(data.progress || 0, `Retrying... (${data.retryCount})`);
        }
      };
      
      const onJobCancelled = (data) => {
        const id = data.jobId || data.id;
        if (id === jobId) {
          cleanup();
          reject(new Error('OCR job was cancelled'));
        }
      };

      if (socket) {
        socket.on('job:progress', onJobProgress);
        socket.on('job:completed', onJobCompleted);
        socket.on('job:failed', onJobFailed);
        socket.on('job:cancelled', onJobCancelled);
      }

      // Low-frequency REST fallback
      const checkRest = async () => {
        handleSignal(); // Check abort
        try {
          const pollRes = await authFetch(`/api/v2/jobs/${jobId}`);
          if (!pollRes.ok) return;
          const { data: job } = await pollRes.json();
          
          if (job.status === 'failed') {
            cleanup();
            reject(new Error(job.error || 'OCR job failed'));
          } else if (job.status === 'cancelled') {
            cleanup();
            reject(new Error('OCR job was cancelled'));
          } else if (job.status === 'completed') {
            regions = job.result?.regions || job.result || [];
            cleanup();
            resolve();
          } else if (job.progressMessage) {
            onProgress(job.progress, job.progressMessage);
          }
        } catch (err) {
          console.error('OCR fallback poll failed:', err);
        }
      };

      fallbackInterval = setInterval(checkRest, 10000); // 10s fallback
    });

    if (regions.length === 0) {
      throw new Error('No text regions detected by Grok Vision.');
    }

    onProgress(50, 'Processing Grok Vision OCR regions...');
    
    let rejectedCount = 0;
    const bubbles = [];
    let fullText = '';

    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const text = r.text || '';

      if (text === '[NO_TEXT]' || !text.trim()) {
        rejectedCount++;
        continue;
      }

      bubbles.push({
        id: Date.now() + i,
        type: r.type || 'speech',
        text: text,
        originalText: text,
        translatedText: '',
        preview: r.preview || '',
        ocrStatus: 'ok',
        ocrIssues: [],
        needsReview: false,
        fontFamily: 'Comic Sans MS',
        fontSize: 30,
        lineHeight: 1.1,
        letterSpacing: 0,
        color: '#000000',
        opacity: 1,
        strokeColor: '#141414',
        strokeWidth: 0.5,
        bbox: { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 },
        text_bbox: r.text_bbox ? { x0: r.text_bbox.x0, y0: r.text_bbox.y0, x1: r.text_bbox.x1, y1: r.text_bbox.y1 } : null,
        text_lines: r.text_lines || [],
        text_alignment: r.text_alignment || 'center',
        reading_direction: r.reading_direction || 'horizontal'
      });
      fullText += text + '\n\n';
    }

    if (rejectedCount > 0) {
    }

    return { bubbles, fullText };
  },

  /**
   * Run Torii OCR + Auto Clean
   */
  async runToriiOCR(file, onProgress) {
    onProgress(10, 'Sending image to Torii...');
    const imageDataUrl = await this.fileToDataUrl(file);

    const response = await authFetch('/api/torii/auto-clean', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!data.inpainted) throw new Error('Torii returned no inpainted image.');

    onProgress(50, 'Processing Torii text objects...');

    const toriiTextObjects = data.toriiTextObjects || [];
    const bubbles = [];

    toriiTextObjects.forEach((obj, i) => {
      let x0 = obj.x;
      let y0 = obj.y;
      let x1 = obj.x + (obj.width || 0);
      let y1 = obj.y + (obj.height || 0);
      
      const oText = obj.originalText || obj.original_text || obj.text || "";
      const tText = obj.text || "";
      
      bubbles.push({
        id: Date.now() + i,
        sourceType: "torii_ocr",
        type: 'speech',
        text: oText,
        originalText: oText,
        translatedText: "",
        toriiTranslatedText: tText,
        ocrStatus: "needsReview",
        ocrIssues: ["Imported from Torii OCR"],
        needsReview: true,
        fontFamily: 'Comic Sans MS',
        fontSize: 30,
        lineHeight: 1.1,
        letterSpacing: 0,
        color: '#000000',
        opacity: 1,
        strokeColor: '#141414',
        strokeWidth: 0.5,
        manuallyAdded: false,
        reviewed: false,
        skipTranslation: false,
        bbox: { x0, y0, x1, y1 }
      });
    });

    const fullText = bubbles.map(b => b.originalText).join('\n\n');
    return { bubbles, fullText, inpaintedImage: data.inpainted };
  }
};
