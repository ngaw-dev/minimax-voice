#!/usr/bin/env node

import dotenv from 'dotenv';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

// Load environment variables from .env file
dotenv.config();

const MAX_TEXT_LENGTH = 10000;
const API_ENDPOINT = 'https://api-uw.minimax.io/v1/t2a_v2';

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
    // Find the last sentence boundary before the limit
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
 * @param {string} apiKey - MiniMax API key
 * @returns {Promise<Buffer>} Audio data as buffer
 */
async function textToAudioStream(text, apiKey) {
  try {
    const response = await axios.post(
      API_ENDPOINT,
      {
        model: 'speech-2.8-hd',
        text: text,
        stream: true,
        voice_setting: {
          voice_id: process.env.MINIMAX_VOICE_ID,
        },
        audio_setting: {
          format: 'mp3'
        }
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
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
        buffer = lines.pop() || ''; // Keep incomplete message in buffer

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
                    console.log(`Skipping duplicate MP3: ${audioChunk.length} bytes (starts with ID3 header)`);
                  } else if (chunkHashes.has(chunkHash)) {
                    console.log(`Duplicate chunk detected: ${audioChunk.length} bytes - SKIPPING`);
                  } else {
                    chunkHashes.add(chunkHash);
                    firstChunkReceived = true;
                    console.log(`Received chunk: ${audioChunk.length} bytes, total chunks: ${chunks.length + 1}`);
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

                  // Check if chunk starts with ID3 header
                  const startsWithID3 = audioChunk.length >= 3 &&
                    audioChunk[0] === 0x49 && audioChunk[1] === 0x44 && audioChunk[2] === 0x33;

                  if (startsWithID3 && firstChunkReceived) {
                    console.log(`Skipping duplicate MP3: ${audioChunk.length} bytes (starts with ID3 header)`);
                  } else if (!chunkHashes.has(chunkHash)) {
                    chunkHashes.add(chunkHash);
                    firstChunkReceived = true;
                    console.log(`Received final chunk: ${audioChunk.length} bytes, total chunks: ${chunks.length + 1}`);
                    chunks.push(audioChunk);
                  } else {
                    console.log(`Duplicate final chunk detected: ${audioChunk.length} bytes - SKIPPING`);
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
          // Check for multiple ID3 headers (hex: 49 44 33) indicating each chunk is a complete MP3
          let id3Count = 0;
          for (let i = 0; i < audioBuffer.length - 2; i++) {
            if (audioBuffer[i] === 0x49 && audioBuffer[i + 1] === 0x44 && audioBuffer[i + 2] === 0x33) {
              id3Count++;
              console.log(`ID3 header found at position ${i}`);
            }
          }
          console.log(`Total ID3 headers found: ${id3Count}`);
          console.log(`Final buffer size: ${(audioBuffer.length / 1024).toFixed(2)} KB`);
          console.log('audioBuffer', audioBuffer);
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
 * Generate a simple beep WAV file buffer
 * @returns {Buffer} WAV file data
 */
function generateBeepBuffer() {
  const sampleRate = 44100;
  const duration = 0.1; // 100ms beep
  const frequency = 800; // 800Hz tone
  const numSamples = Math.floor(sampleRate * duration);
  const byteLength = numSamples * 2; // 16-bit samples

  const wavHeader = Buffer.alloc(44);
  wavHeader.write('RIFF', 0);
  wavHeader.writeUInt32LE(36 + byteLength, 4); // file size
  wavHeader.write('WAVE', 8);
  wavHeader.write('fmt ', 12);
  wavHeader.writeUInt32LE(16, 16); // fmt chunk size
  wavHeader.writeUInt16LE(1, 20); // audio format (PCM)
  wavHeader.writeUInt16LE(1, 22); // num channels
  wavHeader.writeUInt32LE(sampleRate, 24); // sample rate
  wavHeader.writeUInt32LE(sampleRate * 2, 28); // byte rate
  wavHeader.writeUInt16LE(2, 32); // block align
  wavHeader.writeUInt16LE(16, 34); // bits per sample
  wavHeader.write('data', 36);
  wavHeader.writeUInt32LE(byteLength, 40); // data size

  const audioData = Buffer.alloc(byteLength);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const value = Math.sin(2 * Math.PI * frequency * t);
    const sample = Math.max(-32768, Math.min(32767, Math.floor(value * 16383)));
    audioData.writeInt16LE(sample, i * 2);
  }

  return Buffer.concat([wavHeader, audioData]);
}

/**
 * Play a looping dummy sound and return a stop function
 * @returns {Function} Function to stop the dummy sound
 */
function playDummySound() {
  let player = null;
  let isPlaying = false;
  let timeoutId = null;
  const beepFile = path.join(process.env.TMP || '/tmp', `minimax-beep-${Date.now()}.wav`);

  try {
    // Write the beep sound to a temp file
    fs.writeFileSync(beepFile, generateBeepBuffer());

    // Play beep in a loop using afplay
    const playBeep = () => {
      if (!isPlaying) return;

      player = spawn('afplay', [beepFile]);

      player.on('close', () => {
        if (isPlaying) {
          timeoutId = setTimeout(playBeep, 50); // Small gap between beeps
        }
      });

      player.on('error', () => {
        // Ignore errors and continue looping
        if (isPlaying) {
          timeoutId = setTimeout(playBeep, 50);
        }
      });
    };

    isPlaying = true;
    playBeep();

  } catch (e) {
    // If beep generation fails, silently continue
  }

  // Return stop function
  return () => {
    isPlaying = false;
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    if (player) {
      player.kill();
    }
    // Clean up beep file
    try {
      fs.unlinkSync(beepFile);
    } catch (e) {
      // Ignore cleanup errors
    }
  };
}

/**
 * Play audio buffer and return a promise that resolves when playback completes
 * @param {Buffer} audioBuffer - Audio data to play
 * @param {string} tempFilePath - Temporary file path to use
 * @returns {Promise<void>}
 */
function playAudioBuffer(audioBuffer, tempFilePath) {
  return new Promise((resolve, reject) => {
    // Write buffer to temp file
    fs.writeFileSync(tempFilePath, audioBuffer);
    console.log('---- playing audio');

    // Use afplay directly for better control
    const player = spawn('afplay', [tempFilePath]);

    player.on('close', (code) => {
      console.log('---- audio played');
      // Clean up temp file after playback
      try {
        fs.unlinkSync(tempFilePath);
      } catch (e) {
        // Ignore cleanup errors
      }

      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`afplay exited with code ${code}`));
      }
    });

    player.on('error', (err) => {
      // Clean up temp file on error
      try {
        fs.unlinkSync(tempFilePath);
      } catch (e) {
        // Ignore cleanup errors
      }
      reject(err);
    });
  });
}

/**
 * Main function
 */
async function main() {
  // Parse command line arguments
  const args = process.argv.slice(2);

  if (args.length < 1) {
    console.error('Usage: node text-to-audio-stream.js <input.txt|text>');
    console.error('  input.txt : Path to the text file to convert, or provide text directly');
    console.error('\nNote: MINIMAX_API_KEY must be set in .env file or as environment variable');
    process.exit(1);
  }

  const input = args[0];

  // Check for API key
  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    console.error('Error: MINIMAX_API_KEY environment variable is required');
    console.error('Set it with: export MINIMAX_API_KEY=your-api-key');
    process.exit(1);
  }

  try {
    let text;

    // Check if input is a file or direct text
    if (fs.existsSync(input)) {
      console.log(`Reading input file: ${input}`);
      text = fs.readFileSync(input, 'utf-8');
    } else {
      text = input;
    }

    if (text.length === 0) {
      console.error('Error: Input text is empty');
      process.exit(1);
    }

    console.log(`Text length: ${text.length} characters`);

    // Split into chunks if necessary
    const chunks = text.length > MAX_TEXT_LENGTH
      ? splitTextIntoChunks(text, MAX_TEXT_LENGTH)
      : [text];

    if (chunks.length > 1) {
      console.log(`Text exceeds ${MAX_TEXT_LENGTH} characters. Processing ${chunks.length} chunks...`);
    }

    // Process each chunk
    for (let i = 0; i < chunks.length; i++) {
      const chunkNum = i + 1;
      const chunkText = chunks[i];

      console.log(`\nProcessing chunk ${chunkNum}/${chunks.length} (${chunkText.length} characters)...`);
      console.log('Streaming audio from API...');

      // Start dummy sound during streaming
      const stopDummySound = playDummySound();

      const audioBuffer = await textToAudioStream(chunkText, apiKey);

      // Stop dummy sound when audio is ready
      stopDummySound();

      console.log(`✓ Received audio: ${(audioBuffer.length / 1024).toFixed(2)} KB`);

      // Create temp file path for playback
      const tempFile = path.join(process.env.TMP || '/tmp', `minimax-audio-${Date.now()}.mp3`);

      console.log('Playing audio...');
      await playAudioBuffer(audioBuffer, tempFile);
      console.log('✓ Playback complete');
    }

    console.log('\n✓ All done!');

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

main();
