import fs from 'fs';
import path from 'path';

(async () => {
  const imageBuf = fs.readFileSync('C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg');
  const base64Image = 'data:image/jpeg;base64,' + imageBuf.toString('base64');
  fs.writeFileSync('debug_last_image.txt', base64Image);

  const systemPrompt = `You are a manga/manhwa text region detector.
Your task is to identify ALL regions containing text in the provided comic page image.

You MUST respond with a valid JSON object containing exactly these two keys:
1. "regions": an array of region objects.
2. "total_detected": an integer representing the total number of text regions found.

Each region object must have these exact keys:
- "x": number (left edge, in pixels from the left of the image)
- "y": number (top edge, in pixels from the top of the image)
- "width": number (width of the text region in pixels)  
- "height": number (height of the text region in pixels)
- "type": string (one of: "speech", "thought", "narration", "sfx", "text")
- "preview": string (first few characters of text you can see, or empty string)

Estimate coordinates as accurately as possible. Do NOT hallucinate repetitive grids.
If no text regions exist, return {"regions": [], "total_detected": 0}`;

  const userMessage = {
    role: "user",
    content: [
      { type: "text", text: 'Detect ALL text-containing regions on the page, including speech bubbles, narration boxes, captions, sound effects, handwritten text, decorative text, and any visible text area. Missing a region is worse than returning extra regions.' },
      { type: "image_url", image_url: { url: base64Image } }
    ]
  };

  console.log("=== EXACT SYSTEM PROMPT ===");
  console.log(systemPrompt);
  console.log("===========================");
  console.log("=== EXACT USER PROMPT ===");
  console.log(userMessage.content[0].text);
  console.log("=========================");

  console.log("Calling OpenRouter with x-ai/grok-4.3...");

  // We need to read OPENROUTER_API_KEY from .env
  const envContent = fs.readFileSync('C:/Users/ELITE/Desktop/ocr/.env', 'utf-8');
  const openRouterKey = envContent.match(/OPENROUTER_API_KEY=(.*)/)[1].trim();

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${openRouterKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "x-ai/grok-4.3",
      messages: [
        { role: "system", content: systemPrompt },
        userMessage
      ],
      temperature: 0.3,
      max_tokens: 4096,
      response_format: { type: "json_object" }
    })
  });

  const data = await response.json();
  const resultText = data.choices[0].message.content;
  console.log("Raw response received. Saving to disk...");

  fs.writeFileSync('debug_raw_detector_response_v2.json', resultText);
  
  // Also save it to artifacts folder properly
  const artifactsPath = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
  fs.writeFileSync(path.join(artifactsPath, 'debug_raw_detector_response_v2.json'), resultText);
  
  console.log("Done.");
})();
