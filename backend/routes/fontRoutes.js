import express from 'express';
import { readdirSync, statSync } from 'fs';
import { join, extname } from 'path';

const router = express.Router();

router.get('/fonts', (req, res) => {
  const fontsDir = process.env.FONTS_DIR;
  
  if (!fontsDir) {
    return res.status(400).json({ error: 'FONTS_DIR environment variable is not set.' });
  }

  try {
    const files = readdirSync(fontsDir);
    const validExtensions = ['.ttf', '.otf', '.woff', '.woff2'];
    
    const fonts = files
      .filter(file => {
        try {
          const stats = statSync(join(fontsDir, file));
          return stats.isFile() && validExtensions.includes(extname(file).toLowerCase());
        } catch (e) {
          return false; // Skip unreadable files
        }
      })
      .map(file => {
        const ext = extname(file).toLowerCase();
        let format = 'truetype';
        if (ext === '.otf') format = 'opentype';
        if (ext === '.woff') format = 'woff';
        if (ext === '.woff2') format = 'woff2';
        
        // Remove extension and replace hyphens/underscores with spaces for a clean name
        const name = file.replace(/\.[^/.]+$/, "").replace(/[-_]/g, ' ');
        
        return {
          filename: file,
          name: name,
          format: format,
          url: `/fonts/${encodeURIComponent(file)}`
        };
      });

    res.json({ fonts });
  } catch (error) {
    console.error('[Font API] Error reading fonts directory:', error);
    res.status(500).json({ error: 'Failed to read fonts directory.' });
  }
});

export default router;
