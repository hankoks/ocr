import axios from 'axios';

export async function callToriiAutoClean(image) {
  const apiKey = process.env.TORII_API_KEY;
  if (!apiKey || apiKey === 'YOUR_NEW_KEY_HERE') {
    throw new Error('TORII_API_KEY not configured. Add your key to the .env file.');
  }

  const imageBuffer = Buffer.from(image.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const imageType = image.match(/^data:(image\/\w+);base64,/)?.[1] || 'image/jpeg';
  const ext = imageType === 'image/png' ? 'png' : 'jpg';

  const formData = new FormData();
  formData.append('file', new Blob([imageBuffer], { type: imageType }), `image.${ext}`);
  formData.append('target_lang', 'en');
  formData.append('translator', 'gemini-2.5-flash');
  formData.append('font', 'wildwords');
  formData.append('text_align', 'auto');
  formData.append('stroke_disabled', 'false');
  formData.append('min_font_size', '12');
  formData.append('bubbles_only', 'true');

  try {
    const response = await axios.post('https://api.toriitranslate.com/api/v2/upload', formData, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      },
      timeout: 120000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    const success = response.headers['success'];
    const credits = response.headers['credits'];

    if (success !== 'true') {
      throw new Error(`Torii auto-clean failed (HTTP 200 but success header false).`);
    }

    const data = response.data;

    if (!data.inpainted) {
      throw new Error('Torii response missing inpainted image.');
    }

    return {
      inpainted: data.inpainted,
      toriiTextObjects: data.text || [],
      context: data.context || "",
      credits: credits || null
    };

  } catch (err) {
    if (axios.isAxiosError(err)) {
      if (err.code === 'ECONNABORTED') {
        throw new Error('Torii auto-clean request timed out (120s).');
      }
      if (err.response) {
        throw new Error(`Torii auto-clean failed (HTTP ${err.response.status}): ${JSON.stringify(err.response.data)}`);
      }
    }
    throw err;
  }
}
