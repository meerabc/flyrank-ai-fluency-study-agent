const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: 'gemini-3.6-flash' });

const EXTRACTION_PROMPT = `You are analyzing one slide or page from study material.
Identify the core teachable concept, ignoring filler like slide numbers, headers,
or decorative elements. If there is not enough content to identify a real concept,
say so honestly instead of guessing. Respond in this exact format:

CONCEPT: <the core concept in one or two sentences, or "insufficient content">
CONFIDENCE: <high, medium, or low>`;

function base64ToImagePart(dataUrl) {
  const match = dataUrl.match(/^data:(.+);base64,(.+)$/);

  if (!match) {
    return {
      inlineData: {
        data: dataUrl,
        mimeType: 'image/png',
      },
    };
  }

  return {
    inlineData: {
      data: match[2],
      mimeType: match[1],
    },
  };
}

async function extractConcept({ text, images = [] }) {
  const parts = [{ text: `${EXTRACTION_PROMPT}\n\nSlide text: "${text || '(no text on this slide)'}"` }];

  images.forEach((base64Data) => {
    parts.push(base64ToImagePart(base64Data));
  });

  const result = await model.generateContent(parts);
  const responseText = result.response.text();

  const conceptMatch = responseText.match(/CONCEPT:\s*(.+)/);
  const confidenceMatch = responseText.match(/CONFIDENCE:\s*(\w+)/i);

  return {
    concept: conceptMatch ? conceptMatch[1].trim() : responseText.trim(),
    confidence: confidenceMatch ? confidenceMatch[1].toLowerCase() : 'unknown',
  };
}

module.exports = { extractConcept };