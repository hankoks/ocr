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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);

  try {
    const response = await fetch('https://api.toriitranslate.com/api/v2/upload', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}` },
      body: formData,
      signal: controller.signal
    });
    clearTimeout(timeout);

    const success = response.headers.get('success');
    const credits = response.headers.get('credits');

    if (success !== 'true') {
      const errorBody = await response.text();
      throw new Error(`Torii auto-clean failed (HTTP ${response.status}): ${errorBody}`);
    }

    const data = await response.json();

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
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      throw new Error('Torii auto-clean request timed out (120s).');
    }
    throw err;
  }
}
