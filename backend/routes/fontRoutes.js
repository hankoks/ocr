import express from 'express';
import { readdirSync, statSync } from 'fs';
import { join, extname } from 'path';
import { readFontNames, cssStyleFromSubfamily } from '../utils/fontNames.js';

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
        
        // Legacy name, derived from the filename. Existing bubble data was saved
        // against these (e.g. "StayChill PVVD7"), so it is kept as an alias.
        const legacyName = file.replace(/\.[^/.]+$/, "").replace(/[-_]/g, ' ');

        // Real name: what the font itself declares in its `name` table, which is
        // what CSS has to match (e.g. comic.ttf -> "Comic Sans MS").
        const parsed = readFontNames(join(fontsDir, file));
        const family = parsed?.family || legacyName;
        const { weight, style } = cssStyleFromSubfamily(parsed?.subfamily);

        // Registering under both keeps old projects working while new ones use
        // the real family name.
        const aliases = legacyName === family ? [] : [legacyName];

        return {
          filename: file,
          name: family,
          family,
          aliases,
          weight,
          style,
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
