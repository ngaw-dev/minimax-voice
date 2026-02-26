# MiniMax Text-to-Audio CLI Tool

A Node.js CLI tool that converts text files to audio using the MiniMax T2A API.

## Features

- Convert text files to MP3 audio using MiniMax's speech synthesis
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

### Basic Usage

```bash
# .env file is auto-loaded, or set API key explicitly
node text-to-audio.js input.txt output.mp3
```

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

| Variable          | Description          | Required |
| ----------------- | -------------------- | -------- |
| `MINIMAX_API_KEY` | Your MiniMax API key | Yes      |

## Examples

```bash
# .env file is auto-loaded, or set API key explicitly
node text-to-audio.js article.txt article.mp3

# Convert a book (auto-splits into multiple files)
node text-to-audio.js novel.txt novel.mp3
# Output: novel-1.mp3, novel-2.mp3, novel-3.mp3, ...

# Override .env with explicit API key if needed
MINIMAX_API_KEY=sk-xxx node text-to-audio.js speech.txt speech.mp3
```

## How It Works

1. **Reads** the input text file
2. **Checks** if text exceeds 10,000 characters (MiniMax API limit)
3. **Splits** text into chunks if needed, respecting sentence boundaries
4. **Calls** MiniMax T2A API for each chunk
5. **Decodes** hex-encoded audio response to MP3
6. **Saves** audio files with numbered suffixes for chunks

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

# Sound Rags
- https://platform.minimax.io/docs/api-reference/speech-t2a-http
- https://platform.minimax.io/docs/api-reference/speech-t2a-http#body-text
- Interjection tags: Only supported when using speech-2.8-hd or speech-2.8-turbo models. Supported interjections: (laughs), (chuckle), (coughs), (clear-throat), (groans), (breath), (pant), (inhale), (exhale), (gasps), (sniffs), (sighs), (snorts), (burps), (lip-smacking), (humming), (hissing), (emm), (sneezes).
- Emotions: Not supported yet

## License

MIT
