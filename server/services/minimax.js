import axios from 'axios';

const API_ENDPOINT = 'https://api-uw.minimax.io/v1/t2a_v2';
const MINIMAX_API_KEY = process.env.MINIMAX_API_KEY;
const MINIMAX_VOICE_ID = process.env.MINIMAX_VOICE_ID || 'moss_audio_b39bfc3e-1312-11f1-90fe-36953c023630';

const MAX_TEXT_LENGTH = 10000;

/**
 * Split text into chunks that respect sentence boundaries
 * @param {string} text - The text to split
 * @param {number} maxLength - Maximum length per chunk
 * @returns {string[]} Array of text chunks
 */
function splitTextIntoChunks(text, maxLength) {
  const chunks = [];
  let remainingText = text;

  while (remainingText.length > maxLength) {
    let splitIndex = maxLength;

    // Look for sentence endings: . ! ? followed by space or end of string
    const sentenceEndPattern = /[.!?](?:\s|$)/;
    let bestMatch = -1;

    // Search backwards from maxLength for the last sentence ending
    for (let i = maxLength - 1; i >= maxLength - 500 && i >= 0; i--) {
      const substring = remainingText.slice(0, i + 1);
      const match = substring.match(sentenceEndPattern);
      if (match) {
        bestMatch = substring.lastIndexOf(match[0]);
        if (bestMatch !== -1) {
          splitIndex = bestMatch + match[0].length;
          break;
        }
      }
    }

    // If no sentence boundary found, split at nearest space
    if (bestMatch === -1) {
      const lastSpaceIndex = remainingText.lastIndexOf(' ', maxLength);
      if (lastSpaceIndex !== -1) {
        splitIndex = lastSpaceIndex + 1;
      } else {
        splitIndex = maxLength;
      }
    }

    chunks.push(remainingText.slice(0, splitIndex).trim());
    remainingText = remainingText.slice(splitIndex).trim();
  }

  // Add remaining text
  if (remainingText.length > 0) {
    chunks.push(remainingText);
  }

  return chunks;
}

/**
 * Convert text to audio using MiniMax API with streaming
 * @param {string} text - Text to convert
 * @returns {Promise<Buffer>} Audio data as buffer
 */
export async function textToAudio(text) {
  if (!MINIMAX_API_KEY) {
    throw new Error('MINIMAX_API_KEY environment variable is required');
  }

  // Split into chunks if necessary
  const chunks = text.length > MAX_TEXT_LENGTH
    ? splitTextIntoChunks(text, MAX_TEXT_LENGTH)
    : [text];

  const allChunks = [];

  for (const chunkText of chunks) {
    const audioBuffer = await textToAudioChunk(chunkText);
    allChunks.push(audioBuffer);
  }

  // Concatenate all audio chunks
  return Buffer.concat(allChunks);
}

/**
 * Convert a single text chunk to audio
 * @param {string} text - Text chunk to convert
 * @returns {Promise<Buffer>} Audio data as buffer
 */
async function textToAudioChunk(text) {
  try {
    const response = await axios.post(
      API_ENDPOINT,
      {
        model: 'speech-2.8-turbo',
        text: text,
        stream: true,
        voice_setting: {
          voice_id: MINIMAX_VOICE_ID,
        },
        audio_setting: {
          format: 'mp3'
        }
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${MINIMAX_API_KEY}`
        },
        responseType: 'stream'
      }
    );

    // Collect all chunks from the stream
    const chunks = [];
    let buffer = '';
    const chunkHashes = new Set();
    let firstChunkReceived = false;

    return new Promise((resolve, reject) => {
      response.data.on('data', (chunk) => {
        buffer += chunk.toString();

        // Process complete SSE messages (separated by double newlines)
        let lines = buffer.split(/\n\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;

          // SSE format: "data: {json}"
          if (line.startsWith('data:')) {
            const jsonStr = line.slice(5).trim();
            if (jsonStr && jsonStr !== '[DONE]') {
              try {
                const data = JSON.parse(jsonStr);
                // Audio hex data is in data.data.audio
                if (data.data && data.data.audio) {
                  const audioChunk = Buffer.from(data.data.audio, 'hex');
                  const chunkHash = audioChunk.toString('hex');

                  // Check if chunk starts with ID3 header (49 44 33) - indicates a complete MP3
                  const startsWithID3 = audioChunk.length >= 3 &&
                    audioChunk[0] === 0x49 && audioChunk[1] === 0x44 && audioChunk[2] === 0x33;

                  // Skip chunks that start with ID3 header if we already have audio (duplicate MP3)
                  if (startsWithID3 && firstChunkReceived) {
                    // Skip duplicate
                  } else if (chunkHashes.has(chunkHash)) {
                    // Skip duplicate
                  } else {
                    chunkHashes.add(chunkHash);
                    firstChunkReceived = true;
                    chunks.push(audioChunk);
                  }
                }
              } catch (e) {
                // Skip invalid JSON
              }
            }
          }
        }
      });

      response.data.on('end', () => {
        // Process any remaining data in buffer
        if (buffer.trim()) {
          const line = buffer.trim();
          if (line.startsWith('data:')) {
            const jsonStr = line.slice(5).trim();
            if (jsonStr && jsonStr !== '[DONE]') {
              try {
                const data = JSON.parse(jsonStr);
                if (data.data && data.data.audio) {
                  const audioChunk = Buffer.from(data.data.audio, 'hex');
                  const chunkHash = audioChunk.toString('hex');

                  const startsWithID3 = audioChunk.length >= 3 &&
                    audioChunk[0] === 0x49 && audioChunk[1] === 0x44 && audioChunk[2] === 0x33;

                  if (!(startsWithID3 && firstChunkReceived) && !chunkHashes.has(chunkHash)) {
                    chunkHashes.add(chunkHash);
                    firstChunkReceived = true;
                    chunks.push(audioChunk);
                  }
                }
              } catch (e) {
                // Skip invalid JSON
              }
            }
          }
        }

        const audioBuffer = Buffer.concat(chunks);
        if (audioBuffer.length === 0) {
          reject(new Error('No audio data received from streaming response'));
        } else {
          resolve(audioBuffer);
        }
      });

      response.data.on('error', (error) => {
        reject(error);
      });
    });
  } catch (error) {
    if (error.response) {
      throw new Error(
        `API Error: ${error.response.status} - ${JSON.stringify(error.response.data)}`
      );
    }
    throw error;
  }
}

/**
 * Convert text to audio and return as base64 string
 * @param {string} text - Text to convert
 * @returns {Promise<string>} Base64 encoded audio data
 */
export async function textToAudioBase64(text) {
  const audioBuffer = await textToAudio(text);
  return audioBuffer.toString('base64');
}

export default {
  textToAudio,
  textToAudioBase64
};
