import axios from 'axios';

const ANTHROPIC_BASE_URL = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const DEFAULT_MODEL = process.env.ANTHROPIC_DEFAULT_MODEL || 'claude-3-5-haiku-20241022';
const MAX_RESPONSE_WORDS = 200;

// System prompt
const SYSTEM_PROMPT = `You are a helpful assistant.

CRITICAL: Your response MUST be under 200 words. Be concise and direct. If the user asks for code or detailed explanations, keep them brief. Do not exceed 200 words under any circumstances.`;

/**
 * Get AI response from Anthropic API
 * @param {string} message - User message
 * @param {Array} conversationHistory - Previous messages for context
 * @returns {Promise<string>} AI response text
 */
export async function getChatResponse(message, conversationHistory = []) {
  if (!ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY environment variable is required');
  }

  // Build messages array with history
  const messages = [
    ...conversationHistory,
    { role: 'user', content: message }
  ];

  try {
    const response = await axios.post(
      `${ANTHROPIC_BASE_URL}/v1/messages`,
      {
        model: DEFAULT_MODEL,
        max_tokens: 250, // Hard limit for ~200 words
        system: SYSTEM_PROMPT,
        messages: messages
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01'
        }
      }
    );

    return response.data.content[0].text;
  } catch (error) {
    if (error.response) {
      throw new Error(
        `Anthropic API Error: ${error.response.status} - ${JSON.stringify(error.response.data)}`
      );
    }
    throw error;
  }
}

/**
 * Parse conversation history from request
 * @param {Array} history - Array of message objects
 * @returns {Array} Formatted messages for Anthropic API
 */
export function parseConversationHistory(history) {
  if (!Array.isArray(history)) return [];

  return history.map(msg => ({
    role: msg.role || 'user',
    content: msg.content || ''
  })).filter(msg => msg.content && msg.role);
}

export default {
  getChatResponse,
  parseConversationHistory
};
