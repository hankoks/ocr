import { callGrok } from './backend/services/grokService.js';
import fs from 'fs';
const envPath = new URL('./.env', import.meta.url);
if (fs.existsSync(envPath)) {
  const envFile = fs.readFileSync(envPath, 'utf8');
  envFile.split('\n').forEach(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) process.env[match[1]] = match[2].trim();
  });
}

const bubbles = [
  { id: 1, text: "저기, 이봐!", lines: ["저기,", "이봐!"] },
  { id: 2, text: "뭐하는 짓이야?!", lines: ["뭐하는", "짓이야?!"] },
  { id: 3, text: "빨리 도망쳐!", lines: ["빨리", "도망쳐!"] },
  { id: 4, text: "크윽... 너무 강하다...", lines: ["크윽...", "너무", "강하다..."] }
];

async function runTest() {
  const systemPrompt = `You are an expert manga/manhwa translator specializing in Korean -> English translation.
Return the output strictly in the following JSON format:
{
  "translations": [
    {
      "id": 1,
      "translation": "Translated text here.",
      "translated_lines": ["Translated", "text here."]
    }
  ]
}
Maintain the exact same number of lines in 'translated_lines' as the original input 'lines'.
Return ONLY valid JSON. Do not output markdown code blocks or any explanation.`;

  const userPrompt = JSON.stringify({ bubbles }, null, 2);

  const start = Date.now();
  console.log("Sending batch request to Grok...");
  try {
    const result = await callGrok([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ], { model: 'google/gemini-2.5-flash', temperature: 0.2, maxTokens: 4096 });
    
    console.log(`Time taken: ${Date.now() - start}ms`);
    console.log("Raw Response:");
    console.log(result);
    
    try {
      const parsed = JSON.parse(result);
      console.log("\nJSON parsed successfully.");
      console.dir(parsed, { depth: null });
    } catch(e) {
      console.log("\nFailed to parse JSON.");
    }
  } catch (err) {
    console.error(err);
  }
}

runTest();
