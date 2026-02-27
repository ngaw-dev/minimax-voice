# MiniMax Voice

A Node.js toolkit for text-to-speech conversion and AI-powered voice chat using the MiniMax T2A API.

## Features

- **CLI Tools**: Convert text files to MP3 audio using MiniMax's speech synthesis
  - `text-to-audio.js` - Save audio to file
  - `text-to-audio-stream.js` - Stream & play audio directly (faster)
- **Web Chat Interface**: Full-stack voice-enabled chat application
  - Real-time chat with AI responses (Anthropic Claude)
  - Voice synthesis for all AI responses
  - Conversation history support
  - Waiting music during API response loading
- Automatic text chunking for files over 10,000 characters
- Smart sentence boundary detection when splitting text
- High-quality "English expressive narrator" voice

## Installation

```bash
# Install dependencies
pnpm install
```

## Configuration

Create a `.env` file (copy from `.env.example`) and add your API keys:

```bash
cp .env.example .env
# Edit .env and add your API keys
```

Required environment variables:

| Variable           | Description                          | Required |
| ------------------ | ------------------------------------ | -------- |
| `MINIMAX_API_KEY`  | Your MiniMax API key                 | Yes      |
| `ANTHROPIC_API_KEY` | Your Anthropic API key (for web chat) | For web chat |

Get your API keys from:
- MiniMax: https://platform.minimax.io/
- Anthropic: https://console.anthropic.com/

## Usage

### Web Chat Interface

Start the web server and open the chat interface in your browser:

```bash
# Start the server
pnpm dev

# Or alternatively
pnpm server
```

Then open http://localhost:3000 in your browser.

Features:
- Real-time chat with AI assistant
- Voice responses for all AI messages
- Conversation history maintained during session
- Waiting music during API response loading
- Play/pause controls for voice responses

### CLI Tool 1: Save Audio to File (`text-to-audio.js`)

Converts text and saves the audio to a file.

```bash
node text-to-audio.js input.txt output.mp3
```

### CLI Tool 2: Stream & Play Audio (`text-to-audio-stream.js`)

Converts text using streaming API and plays audio directly. Faster time-to-first-audio.

```bash
# From a file
node text-to-audio-stream.js input.txt

# Direct text input
node text-to-audio-stream.js "Hello, this is a test"
```

**Note**: The streaming script requires `play-sound` dependency and a working audio player on your system.

### CLI: Large Files (Auto-split)

For text files over 10,000 characters, the tool automatically splits the text and creates numbered output files:

```bash
node text-to-audio.js large-book.txt audiobook.mp3
# Creates: audiobook-1.mp3, audiobook-2.mp3, etc.
```

### CLI Arguments

| Argument     | Description                      | Required |
| ------------ | -------------------------------- | -------- |
| `input.txt`  | Path to the text file to convert | Yes      |
| `output.mp3` | Path for the output audio file   | Yes      |

## Examples

```bash
# Start web chat interface
pnpm dev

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

### Web Chat Application

1. **Server** (`server/server.js`): Express.js server serving static files and API routes
2. **Chat API** (`server/routes/chat.js`):
   - Receives user messages with conversation history
   - Calls Anthropic API for AI response
   - Sends response text to MiniMax TTS API
   - Returns both text and audio to client
3. **Client** (`client/app.js`):
   - Handles chat UI and user interactions
   - Manages conversation history
   - Plays waiting music during API calls
   - Auto-plays voice responses
   - Provides play/pause controls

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
- Anthropic API key (for web chat)
- Dependencies installed via pnpm:
  - `axios` - HTTP client for API requests
  - `express` - Web server for chat interface
  - `cors` - Cross-origin resource sharing
  - `dotenv` - Environment variable management
  - `play-sound` - Audio playback for CLI streaming (requires `mpv` or similar player)
  - `ws` - WebSocket support

For CLI streaming audio playback, install a player:
```bash
brew install mpv
```

## API Reference

### MiniMax Text-to-Speech
- **Documentation**: https://platform.minimax.io/docs/api-reference/speech-t2a-http
- **Endpoint**: `https://api-uw.minimax.io/v1/t2a_v2`
- **Model**: `speech-2.8-hd`
- **Voice**: `English_expressive_narrator`
- **Format**: MP3
- **Text limit**: 10,000 characters per request

### Supported Interjection Tags
Only supported when using `speech-2.8-hd` or `speech-2.8-turbo` models:
`(laughs)`, `(chuckle)`, `(coughs)`, `(clear-throat)`, `(groans)`, `(breath)`, `(pant)`, `(inhale)`, `(exhale)`, `(gasps)`, `(sniffs)`, `(sighs)`, `(snorts)`, `(burps)`, `(lip-smacking)`, `(humming)`, `(hissing)`, `(emm)`, `(sneezes)`

## Project Structure

```
minimax-voice/
├── client/                 # Web chat interface
│   ├── index.html         # Chat UI
│   ├── app.js             # Client-side logic
│   ├── styles.css         # Styles
│   └── waiting-music.mp3  # Loading music
├── server/                # Express.js backend
│   ├── server.js          # Main server
│   ├── routes/
│   │   └── chat.js        # Chat API endpoint
│   └── services/
│       ├── anthropic.js   # Anthropic AI integration
│       └── minimax.js     # MiniMax TTS integration
├── text-to-audio.js       # CLI: Save to file
├── text-to-audio-stream.js # CLI: Stream & play
└── package.json
```

## License

MIT
