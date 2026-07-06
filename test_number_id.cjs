const fetch = require('node-fetch');

(async () => {
  const bubbles = [{ id: 1681234560, text: '...그런데, 진짜 아픈 것은 아니겠지요?' }];
  const payload = {
    prompt: JSON.stringify(bubbles, null, 2),
    engine: 'grok',
    systemPrompt: `You are a professional comic and manga translator. Translate the following text into en. 
Maintain the tone, style, and formatting of the original text. Keep it concise as it must fit in speech bubbles.
The user will provide a JSON array of objects, each containing an 'id' and 'text'.
Respond ONLY with a valid JSON array of objects containing 'id' and 'translatedText'. 
Do not wrap your response in markdown blocks.`
  };

  try {
    const res = await fetch('http://127.0.0.1:3001/api/translate/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    const text = await res.text();
    console.log("Status:", res.status);
    console.log("Response:", text);
  } catch (err) {
    console.error(err);
  }
})();
