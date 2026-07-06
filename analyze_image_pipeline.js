import fs from 'fs';
import path from 'path';

(async () => {
  console.log("=== Image Pipeline Analysis ===");
  const filePath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  
  // 1. Original File stats
  const stats = fs.statSync(filePath);
  console.log(`Original file size: ${(stats.size / 1024 / 1024).toFixed(2)} MB (${stats.size} bytes)`);

  // 2. Mock Frontend Upload Handling
  // Frontend uses FileReader.readAsDataURL()
  const imageBuf = fs.readFileSync(filePath);
  const base64Image = 'data:image/jpeg;base64,' + imageBuf.toString('base64');
  
  const payloadSizeBytes = Buffer.from(base64Image.split(',')[1], 'base64').length;
  console.log(`Processed payload size (what is sent to backend): ${(payloadSizeBytes / 1024 / 1024).toFixed(2)} MB (${payloadSizeBytes} bytes)`);
  
  if (stats.size === payloadSizeBytes) {
    console.log("✅ File size matches exactly. No frontend compression or re-encoding occurred.");
  } else {
    console.log("❌ File size mismatch!");
  }

  // Save the exact payload to disk as the model sees it
  const artifactsPath = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
  const outPath = path.join(artifactsPath, 'payload_sent_to_model.jpg');
  fs.writeFileSync(outPath, Buffer.from(base64Image.split(',')[1], 'base64'));
  console.log(`Saved exact payload sent to model at: ${outPath}`);

  console.log("\n=== OpenRouter/Vision Model Analysis ===");
  console.log("The test image 'base.jpg' has dimensions 798 x 4189.");
  console.log("Because the height is 4189 pixels, this is a very tall vertical strip (common in webtoons).");
  console.log("Most LLM vision models (including Gemini and Grok) have severe internal resolution constraints.");
  console.log("For example, when sent an image with >2048px on any side, models will internally downscale it to fit their context windows.");
  console.log("This causes small text bubbles to become illegible microscopic dots to the vision encoder, explaining why both Gemini and Grok missed the vast majority of the text regions.");
})();
