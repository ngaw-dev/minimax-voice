#!/usr/bin/env node

import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import WebSocket from 'ws';
import { spawn } from 'child_process';

// Load environment variables from .env file
dotenv.config();

const MAX_TEXT_LENGTH = 10000;
const WS_ENDPOINT = 'wss://api.minimax.io/ws/v1/t2a_v2';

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
 * MPV Player class for real-time audio streaming
 */
class MPVPlayer {
  constructor() {
    this.process = null;
    this.started = false;
  }

  /**
   * Start the MPV player process
   * @returns {boolean} True if started successfully
   */
  start() {
    try {
      // MPV reads from stdin (fd://0)
      this.process = spawn('mpv', [
        '--no-cache',
        '--no-terminal',
        '--',
        'fd://0'
      ], {
        stdin: 'pipe',
        stdout: 'ignore',
        stderr: 'ignore'
      });

      this.process.on('error', (err) => {
        if (err.code === 'ENOENT') {
          console.error('Error: mpv not found. Please install mpv:');
          console.error('  macOS: brew install mpv');
          console.error('  Linux: sudo apt install mpv');
          console.error('  Windows: Download from https://mpv.io/installation/');
        } else {
          console.error('Failed to start mpv:', err.message);
        }
        this.started = false;
      });

      this.process.on('close', (code) => {
        this.started = false;
      });

      this.started = true;
      console.log('MPV player started');
      return true;
    } catch (err) {
      console.error('Failed to start mpv:', err.message);
      return false;
    }
  }

  /**
   * Play an audio chunk
   * @param {Buffer} audioBuffer - Audio data to play
   * @returns {boolean} True if played successfully
   */
  playChunk(audioBuffer) {
    if (!this.started || !this.process || !this.process.stdin.writable) {
      return false;
    }

    try {
      this.process.stdin.write(audioBuffer);
      return true;
    } catch (err) {
      console.error('Play chunk failed:', err.message);
      return false;
    }
  }

  /**
   * Close the MPV player and wait for playback to finish
   * @returns {Promise<void>}
   */
  async close() {
    if (this.process && this.process.stdin) {
      // Close stdin to signal end of audio
      this.process.stdin.end();

      // Wait for mpv to finish playback (up to 60 seconds)
      await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          this.process.kill();
          resolve();
        }, 60000);

        this.process.on('close', () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
    this.started = false;
  }

  /**
   * Force stop the player
   */
  stop() {
    if (this.process) {
      this.process.kill();
      this.started = false;
    }
  }
}

/**
 * Establish WebSocket connection
 * @param {string} apiKey - MiniMax API key
 * @returns {Promise<WebSocket>} Connected WebSocket
 */
function establishConnection(apiKey) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_ENDPOINT, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      },
      rejectUnauthorized: false // Allow self-signed certs
    });

    ws.on('open', () => {
      // Wait for connected_success event
      const messageHandler = (data) => {
        try {
          const msg = JSON.parse(data.toString());
          if (msg.event === 'connected_success') {
            ws.off('message', messageHandler);
            console.log('WebSocket connected successfully');
            resolve(ws);
          }
        } catch (err) {
          // Ignore parse errors
        }
      };

      ws.on('message', messageHandler);

      // Timeout if no connected_success within 10 seconds
      setTimeout(() => {
        ws.off('message', messageHandler);
        ws.close();
        reject(new Error('Connection timeout - no connected_success event received'));
      }, 10000);
    });

    ws.on('error', (err) => {
      reject(new Error(`WebSocket connection failed: ${err.message}`));
    });
  });
}

/**
 * Start the T2A task
 * @param {WebSocket} ws - WebSocket connection
 * @returns {Promise<boolean>} True if task started successfully
 */
function startTask(ws) {
  return new Promise((resolve, reject) => {
    const startMsg = {
      event: 'task_start',
      model: 'speech-2.8-hd',
      voice_setting: {
        voice_id: process.env.MINIMAX_VOICE_ID || 'male-qn-qingse',
        speed: 1,
        vol: 1,
        pitch: 0,
        english_normalization: false
      },
      audio_setting: {
        sample_rate: 32000,
        bitrate: 128000,
        format: 'mp3',
        channel: 1
      }
    };

    ws.send(JSON.stringify(startMsg));

    const messageHandler = (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.event === 'task_started') {
          ws.off('message', messageHandler);
          console.log('Task started successfully');
          resolve(true);
        } else if (msg.event === 'error') {
          ws.off('message', messageHandler);
          reject(new Error(`Task start failed: ${JSON.stringify(msg)}`));
        }
      } catch (err) {
        // Ignore parse errors
      }
    };

    ws.on('message', messageHandler);

    // Timeout after 10 seconds
    setTimeout(() => {
      ws.off('message', messageHandler);
      reject(new Error('Task start timeout'));
    }, 10000);
  });
}

/**
 * Send text and receive audio with real-time playback
 * @param {WebSocket} ws - WebSocket connection
 * @param {string} text - Text to convert
 * @param {MPVPlayer} player - MPV player instance
 * @returns {Promise<{audioData: Buffer, waitTime: number}>}
 */
function continueTaskWithStreamPlay(ws, text, player) {
  return new Promise((resolve, reject) => {
    ws.send(JSON.stringify({
      event: 'task_continue',
      text: text
    }));

    let chunkCounter = 1;
    let totalAudioSize = 0;
    const audioChunks = [];

    const messageHandler = (data) => {
      try {
        const msg = JSON.parse(data.toString());

        // Process audio chunks
        if (msg.data && msg.data.audio) {
          const audioHex = msg.data.audio;
          if (audioHex) {
            const audioBytes = Buffer.from(audioHex, 'hex');
            console.log(`Playing chunk #${chunkCounter} (${audioBytes.length} bytes)`);

            if (player.playChunk(audioBytes)) {
              totalAudioSize += audioBytes.length;
              audioChunks.push(audioBytes);
              chunkCounter++;
            }
          }
        }

        // Check if synthesis is complete
        if (msg.is_final) {
          ws.off('message', messageHandler);
          console.log(`Audio synthesis completed: ${chunkCounter - 1} chunks, ${totalAudioSize} bytes total`);

          // Close mpv stdin to signal end of audio
          if (player.process && player.process.stdin) {
            player.process.stdin.end();
          }

          const audioData = Buffer.concat(audioChunks);

          // Calculate estimated wait time for playback to complete
          // Rough estimate: ~128kbps MP3, so bytes * 8 / 128000 = seconds
          const estimatedDuration = (totalAudioSize * 8 / 128000);
          const waitTime = Math.max(estimatedDuration + 2, 5);

          resolve({ audioData, waitTime });
        }

      } catch (err) {
        // Ignore parse errors for non-JSON messages
      }
    };

    ws.on('message', messageHandler);

    // Timeout after 5 minutes
    setTimeout(() => {
      ws.off('message', messageHandler);
      reject(new Error('Audio synthesis timeout'));
    }, 300000);
  });
}

/**
 * Close WebSocket connection
 * @param {WebSocket} ws - WebSocket connection
 */
function closeConnection(ws) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify({ event: 'task_finish' }));
      ws.close();
    } catch (err) {
      // Ignore errors during close
    }
  }
}

/**
 * Main function
 */
async function main() {
  // Parse command line arguments
  const args = process.argv.slice(2);

  if (args.length < 1) {
    console.error('Usage: node text-to-audio-websocket.js <input.txt|text> [output.mp3]');
    console.error('  input.txt  : Path to the text file to convert, or provide text directly');
    console.error('  output.mp3 : Optional output file path (default: output.mp3)');
    console.error('\nNote: MINIMAX_API_KEY must be set in .env file or as environment variable');
    console.error('Note: mpv player must be installed for real-time playback');
    process.exit(1);
  }

  const input = args[0];
  const outputFile = args[1] || 'output.mp3';

  // Check for API key
  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    console.error('Error: MINIMAX_API_KEY environment variable is required');
    console.error('Set it with: export MINIMAX_API_KEY=your-api-key');
    process.exit(1);
  }

  // Check for voice_id
  if (!process.env.MINIMAX_VOICE_ID) {
    console.warn('Warning: MINIMAX_VOICE_ID not set, using default: male-qn-qingse');
  }

  let ws = null;
  const player = new MPVPlayer();
  let allAudioData = [];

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

    // Start MPV player
    if (!player.start()) {
      console.error('Failed to start MPV player. Please install mpv:');
      console.error('  macOS: brew install mpv');
      console.error('  Linux: sudo apt install mpv');
      process.exit(1);
    }

    // Establish WebSocket connection
    console.log('Connecting to WebSocket server...');
    ws = await establishConnection(apiKey);

    // Start task
    console.log('Starting T2A task...');
    if (!await startTask(ws)) {
      throw new Error('Failed to start task');
    }

    // Process each chunk
    for (let i = 0; i < chunks.length; i++) {
      const chunkNum = i + 1;
      const chunkText = chunks[i];

      console.log(`\nProcessing chunk ${chunkNum}/${chunks.length} (${chunkText.length} characters)...`);
      console.log('Sending text for synthesis...');

      const { audioData, waitTime } = await continueTaskWithStreamPlay(ws, chunkText, player);

      console.log(`✓ Received audio: ${(audioData.length / 1024).toFixed(2)} KB`);
      allAudioData.push(audioData);

      // Wait for playback to complete before processing next chunk
      console.log(`Waiting ${waitTime.toFixed(1)} seconds for playback to complete...`);
      await new Promise(resolve => setTimeout(resolve, waitTime * 1000));

      if (i < chunks.length - 1) {
        // Restart MPV for next chunk
        console.log('Restarting MPV for next chunk...');
        player.stop();
        await new Promise(resolve => setTimeout(resolve, 500));
        if (!player.start()) {
          throw new Error('Failed to restart MPV player');
        }
      }
    }

    // Save complete audio file
    const finalAudio = Buffer.concat(allAudioData);
    fs.writeFileSync(outputFile, finalAudio);
    console.log(`\n✓ Audio saved to: ${outputFile}`);
    console.log(`✓ Total audio size: ${(finalAudio.length / 1024).toFixed(2)} KB`);
    console.log('\n✓ All done!');

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  } finally {
    // Cleanup
    await player.close();
    if (ws) {
      closeConnection(ws);
    }
  }
}

main();
