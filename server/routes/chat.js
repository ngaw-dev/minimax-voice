import express from 'express';
import { getChatResponse, parseConversationHistory } from '../services/anthropic.js';
import { textToAudioBase64 } from '../services/minimax.js';

const router = express.Router();

/**
 * POST /api/chat
 * Main chat endpoint - takes user message, returns AI text + audio
 *
 * Body:
 * {
 *   message: string,
 *   history?: Array<{role: string, content: string}>
 * }
 *
 * Returns:
 * {
 *   text: string,
 *   audio: string (base64),
 *   error?: string
 * }
 */
router.post('/', async (req, res) => {
  const { message, history } = req.body;

  // Validate input
  if (!message || typeof message !== 'string') {
    return res.status(400).json({
      error: 'Message is required and must be a string'
    });
  }

  if (message.trim().length === 0) {
    return res.status(400).json({
      error: 'Message cannot be empty'
    });
  }

  try {
    // Parse conversation history
    const conversationHistory = parseConversationHistory(history);

    // Step 1: Get AI text response
    console.log(`📝 Getting AI response for: "${message.substring(0, 50)}..."`);
    const aiText = await getChatResponse(message, conversationHistory);
    console.log(`✓ AI response received: ${aiText.substring(0, 50)}...`);

    // Step 2: Convert AI response to audio
    console.log('🔊 Converting to audio...');
    const audioBase64 = await textToAudioBase64(aiText);
    console.log(`✓ Audio generated: ${(audioBase64.length / 1024).toFixed(2)} KB base64`);

    // Return both text and audio
    res.json({
      text: aiText,
      audio: audioBase64
    });

  } catch (error) {
    console.error('Error in /api/chat:', error.message);

    // Return appropriate status code
    const statusCode = error.message.includes('API Error') ? 502 : 500;

    res.status(statusCode).json({
      error: error.message,
      text: null,
      audio: null
    });
  }
});

/**
 * GET /api/chat/health
 * Health check endpoint
 */
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

export default router;
