#!/usr/bin/env node

import dotenv from 'dotenv';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';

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
 * Convert text to audio using MiniMax API
 * @param {string} text - Text to convert
 * @param {string} apiKey - MiniMax API key
 * @returns {Promise<Buffer>} Audio data as buffer
 */
async function textToAudio(text, apiKey) {
  try {
    const response = await axios.post(
      API_ENDPOINT,
      {
        model: 'speech-2.8-hd',
        text: text,
        stream: false,
        output_format: 'hex',
        voice_setting: {
            voice_id: 'moss_audio_7b94165c-1301-11f1-ac74-7afee3fc1288'
        },
        audio_setting: {
          format: 'mp3'
        }
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        }
      }
    );

    // Decode hex string to buffer
    // The API returns the audio data nested in response.data.data.audio
    const audioHex = response.data.data?.audio || response.data.audio;
    if (!audioHex) {
      throw new Error(
        `API response missing 'audio' field. Full response: ${JSON.stringify(response.data)}`
      );
    }
    const audioBuffer = Buffer.from(audioHex, 'hex');
    return audioBuffer;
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
 * Generate output filename with chunk number
 * @param {string} basePath - Original output path
 * @param {number} chunkNum - Chunk number (1-indexed)
 * @returns {string} Output filename
 */
function getChunkFileName(basePath, chunkNum) {
  const parsedPath = path.parse(basePath);
  if (chunkNum === 1) {
    return basePath;
  }
  return path.join(parsedPath.dir, `${parsedPath.name}-${chunkNum}${parsedPath.ext}`);
}

/**
 * Main function
 */
async function main() {
  // Parse command line arguments
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.error('Usage: node text-to-audio.js <input.txt> <output.mp3>');
    console.error('  input.txt  : Path to the text file to convert');
    console.error('  output.mp3 : Path for the output audio file');
    console.error('\nNote: MINIMAX_API_KEY must be set in .env file or as environment variable');
    process.exit(1);
  }

  const [inputPath, outputPath] = args;

  // Check for API key
  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    console.error('Error: MINIMAX_API_KEY environment variable is required');
    console.error('Set it with: export MINIMAX_API_KEY=your-api-key');
    process.exit(1);
  }

  // Check if input file exists
  if (!fs.existsSync(inputPath)) {
    console.error(`Error: Input file not found: ${inputPath}`);
    process.exit(1);
  }

  try {
    // Read input file
    console.log(`Reading input file: ${inputPath}`);
    const text = fs.readFileSync(inputPath, 'utf-8');

    if (text.length === 0) {
      console.error('Error: Input file is empty');
      process.exit(1);
    }

    console.log(`Text length: ${text.length} characters`);

    // Split into chunks if necessary
    const chunks = text.length > MAX_TEXT_LENGTH
      ? splitTextIntoChunks(text, MAX_TEXT_LENGTH)
      : [text];

    if (chunks.length > 1) {
      console.log(`Text exceeds ${MAX_TEXT_LENGTH} characters. Splitting into ${chunks.length} chunks...`);
      console.log('Output files will be numbered (e.g., output-1.mp3, output-2.mp3, ...)');
    }

    // Process each chunk
    for (let i = 0; i < chunks.length; i++) {
      const chunkNum = i + 1;
      const chunkText = chunks[i];
      const outputFile = getChunkFileName(outputPath, chunkNum);

      console.log(`\nProcessing chunk ${chunkNum}/${chunks.length} (${chunkText.length} characters)...`);

      const audioBuffer = await textToAudio(chunkText, apiKey);

      // Ensure output directory exists
      const outputDir = path.dirname(outputFile);
      if (!fs.existsSync(outputDir) && outputDir !== '.') {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      // Write audio file
      fs.writeFileSync(outputFile, audioBuffer);
      console.log(`✓ Saved: ${outputFile} (${audioBuffer.length} bytes)`);
    }

    console.log('\n✓ Conversion complete!');
    if (chunks.length > 1) {
      console.log(`Created ${chunks.length} file(s) starting with: ${getChunkFileName(outputPath, 1)}`);
    }

    // Play the audio file
    console.log('\nPlaying audio...');
    exec(`open "${getChunkFileName(outputPath, 1)}"`, (error) => {
      if (error) {
        console.error('Failed to play audio:', error.message);
      }
    });

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

main();
