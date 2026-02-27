# MiniMax Text-to-Audio CLI Tool

A Node.js CLI tool that converts text files to audio using the MiniMax T2A API.

## Features

- Convert text files to MP3 audio using MiniMax's speech synthesis
- **Two modes**:
  - `text-to-audio.js` - Save audio to file
  - `text-to-audio-stream.js` - Stream & play audio directly (faster)
- Automatic text chunking for files over 10,000 characters
- Smart sentence boundary detection when splitting text
- Numbered output files for multi-chunk conversions
- High-quality "English expressive narrator" voice

## Installation

```bash
# Install dependencies
pnpm install
```

## Configuration

Create a `.env` file (copy from `.env.example`) and add your API key:

```bash
cp .env.example .env
# Edit .env and add your API key
```

The script automatically loads environment variables from `.env` using dotenv.

Alternatively, set the API key directly:

```bash
export MINIMAX_API_KEY=your-api-key-here
```

Get your API key from: https://platform.minimax.io/

## Usage

### Script 1: Save Audio to File (`text-to-audio.js`)

Converts text and saves the audio to a file.

```bash
node text-to-audio.js input.txt output.mp3
```

### Script 2: Stream & Play Audio (`text-to-audio-stream.js`)

Converts text using streaming API and plays audio directly. Faster time-to-first-audio.

```bash
# From a file
node text-to-audio-stream.js input.txt

# Direct text input
node text-to-audio-stream.js "Hello, this is a test"
```

**Note**: The streaming script requires `play-sound` dependency and a working audio player on your system.

### Large Files (Auto-split)

For text files over 10,000 characters, the tool automatically splits the text and creates numbered output files:

```bash
MINIMAX_API_KEY=xxx node text-to-audio.js large-book.txt audiobook.mp3
# Creates: audiobook-1.mp3, audiobook-2.mp3, etc.
```

### Arguments

| Argument     | Description                      | Required |
| ------------ | -------------------------------- | -------- |
| `input.txt`  | Path to the text file to convert | Yes      |
| `output.mp3` | Path for the output audio file   | Yes      |

### Environment Variables

| Variable            | Description                | Required | Default              |
| ------------------- | -------------------------- | -------- | -------------------- |
| `MINIMAX_API_KEY`   | Your MiniMax API key       | Yes      | -                    |
| `MINIMAX_VOICE_ID`  | Voice ID to use            | No       | `English_Expressive_...` |

## Examples

```bash
# Save audio to file
node text-to-audio.js article.txt article.mp3

# Stream and play audio directly
node text-to-audio-stream.js article.txt

# Play direct text
node text-to-audio-stream.js "Hello world!"

# Convert a book (auto-splits into multiple files)
node text-to-audio.js novel.txt novel.mp3
# Output: novel-1.mp3, novel-2.mp3, novel-3.mp3, ...
```

## How It Works

### `text-to-audio.js` (Save to File)
1. **Reads** the input text file
2. **Checks** if text exceeds 10,000 characters (MiniMax API limit)
3. **Splits** text into chunks if needed, respecting sentence boundaries
4. **Calls** MiniMax T2A API for each chunk
5. **Decodes** hex-encoded audio response to MP3
6. **Saves** audio files with numbered suffixes for chunks

### `text-to-audio-stream.js` (Stream & Play)
1. **Reads** input from file or direct text
2. **Streams** audio from MiniMax API using SSE (reduces time-to-first-audio)
3. **Collects** audio chunks from the stream
4. **Plays** audio using system's default player
5. **Cleans up** temporary files after playback

## Text Splitting

When a text file exceeds 10,000 characters:

- Text is split at sentence boundaries (`.`, `!`, `?`)
- Falls back to word boundaries if no sentence ending is found
- Each chunk is processed separately
- Output files are numbered: `output-1.mp3`, `output-2.mp3`, etc.

## API Reference

- **Documentation**: https://platform.minimax.io/docs/api-reference/speech-t2a-http
- **Endpoint**: `https://api-uw.minimax.io/v1/t2a_v2`
- **Model**: `speech-2.8-hd`
- **Voice**: `English_expressive_narrator`
- **Format**: MP3
- **Text limit**: 10,000 characters per request

## Requirements

- Node.js (ES modules enabled)
- MiniMax API key
- `axios` dependency (installed via pnpm)
- `play-sound` dependency (for `text-to-audio-stream.js` only - requires a working audio player on your system)
- `brew install mpv`

# Sound Rags
- https://platform.minimax.io/docs/api-reference/speech-t2a-http
- https://platform.minimax.io/docs/api-reference/speech-t2a-http#body-text
- Interjection tags: Only supported when using speech-2.8-hd or speech-2.8-turbo models. Supported interjections: (laughs), (chuckle), (coughs), (clear-throat), (groans), (breath), (pant), (inhale), (exhale), (gasps), (sniffs), (sighs), (snorts), (burps), (lip-smacking), (humming), (hissing), (emm), (sneezes).
- Emotions: Not supported yet

# TODO
- https://elevenlabs.io/speech-to-text
- Check usage https://platform.minimax.io/user-center/payment/audio-subscription

## License

MIT
