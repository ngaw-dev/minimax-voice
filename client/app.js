// State
let conversationHistory = [];
let isPlaying = {};
let currentAudio = null;
let waitingMusic = null;

// Load waiting music
const waitingMusicAudio = new Audio('/waiting-music.mp3');
waitingMusicAudio.loop = true;
waitingMusicAudio.volume = 0.3; // 30% volume

// DOM elements
const messagesContainer = document.getElementById('messages');
const chatForm = document.getElementById('chat-form');
const messageInput = document.getElementById('message-input');
const sendButton = document.getElementById('send-button');
const typingIndicator = document.getElementById('typing-indicator');
const statusIndicator = document.getElementById('status-indicator');
const statusText = statusIndicator.querySelector('.status-text');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  checkHealth();
  messageInput.focus();
});

// Check API health
async function checkHealth() {
  try {
    const response = await fetch('/api/chat/health');
    if (response.ok) {
      setStatus('connected', 'Ready');
      enableInput();
    } else {
      setStatus('error', 'API unavailable');
    }
  } catch (error) {
    setStatus('error', 'Connection failed');
    console.error('Health check failed:', error);
  }
}

// Set connection status
function setStatus(status, text) {
  statusIndicator.className = `status-indicator ${status}`;
  statusText.textContent = text;
}

// Enable/disable input
function enableInput() {
  messageInput.disabled = false;
  sendButton.disabled = false;
}

function disableInput() {
  messageInput.disabled = true;
  sendButton.disabled = true;
}

// Waiting music controls
function playWaitingMusic() {
  waitingMusicAudio.currentTime = 0;
  waitingMusicAudio.play().catch(e => console.log('Waiting music play failed:', e));
}

function stopWaitingMusic() {
  waitingMusicAudio.pause();
  waitingMusicAudio.currentTime = 0;
}

// Add message to chat
function addMessage(type, content, audioData = null) {
  const messageId = Date.now();
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${type}`;

  const sender = document.createElement('div');
  sender.className = 'sender';
  sender.textContent = type === 'user' ? 'You' : 'AI Assistant';

  const textContent = document.createElement('div');
  textContent.className = 'content';
  textContent.textContent = content;

  messageDiv.appendChild(sender);
  messageDiv.appendChild(textContent);

  // Add audio controls for AI messages
  if (type === 'assistant' && audioData) {
    const audioControls = document.createElement('div');
    audioControls.className = 'audio-controls';

    const playButton = document.createElement('button');
    playButton.className = 'play-button';
    playButton.innerHTML = `
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5v14l11-7z"/>
      </svg>
      Play
    `;

    playButton.onclick = () => playAudio(messageId, audioData, playButton);

    audioControls.appendChild(playButton);
    messageDiv.appendChild(audioControls);
  }

  messagesContainer.appendChild(messageDiv);
  scrollToBottom();

  return messageId;
}

// Add error message
function addError(message) {
  const messageDiv = document.createElement('div');
  messageDiv.className = 'message error';
  messageDiv.textContent = `Error: ${message}`;
  messagesContainer.appendChild(messageDiv);
  scrollToBottom();
}

// Play audio from base64
function playAudio(messageId, base64Audio, button) {
  // Stop currently playing audio
  if (currentAudio && !currentAudio.paused) {
    currentAudio.pause();
    currentAudio = null;
    // Reset all playing buttons
    document.querySelectorAll('.play-button.playing').forEach(btn => {
      btn.classList.remove('playing');
      btn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5v14l11-7z"/>
        </svg>
        Play
      `;
    });
  }

  // Toggle off if clicking the same button
  if (isPlaying[messageId]) {
    isPlaying[messageId] = false;
    return;
  }

  // Create and play audio
  try {
    const audioSrc = `data:audio/mpeg;base64,${base64Audio}`;
    currentAudio = new Audio(audioSrc);

    currentAudio.onplay = () => {
      isPlaying[messageId] = true;
      button.classList.add('playing');
      button.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
        </svg>
        Stop
      `;
    };

    currentAudio.onended = () => {
      isPlaying[messageId] = false;
      button.classList.remove('playing');
      button.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5v14l11-7z"/>
        </svg>
        Play
      `;
      currentAudio = null;
    };

    currentAudio.onerror = () => {
      isPlaying[messageId] = false;
      button.classList.remove('playing');
      button.innerHTML = `
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5v14l11-7z"/>
        </svg>
        Play
      `;
      currentAudio = null;
    };

    currentAudio.play().catch(err => {
      console.error('Playback failed:', err);
    });
  } catch (error) {
    console.error('Error playing audio:', error);
  }
}

// Scroll to bottom of messages
function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Show/hide typing indicator
function showTyping() {
  typingIndicator.classList.remove('hidden');
  scrollToBottom();
}

function hideTyping() {
  typingIndicator.classList.add('hidden');
}

// Set loading state on send button
function setLoading(loading) {
  if (loading) {
    sendButton.classList.add('loading');
    sendButton.disabled = true;
  } else {
    sendButton.classList.remove('loading');
    sendButton.disabled = false;
  }
}

// Handle form submission
chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const message = messageInput.value.trim();
  if (!message) return;

  // Add user message
  addMessage('user', message);
  conversationHistory.push({ role: 'user', content: message });

  // Clear input
  messageInput.value = '';
  disableInput();
  setLoading(true);
  showTyping();
  playWaitingMusic(); // Start waiting music

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: message,
        history: conversationHistory
      })
    });

    const data = await response.json();

    if (response.ok && data.text) {
      // Add AI message with audio
      addMessage('assistant', data.text, data.audio);
      conversationHistory.push({ role: 'assistant', content: data.text });

      // Auto-play audio
      const lastPlayButton = messagesContainer.querySelector('.message:last-child .play-button');
      if (lastPlayButton) {
        lastPlayButton.click();
      }
    } else {
      addError(data.error || 'Failed to get response');
    }
  } catch (error) {
    console.error('Chat error:', error);
    addError(error.message || 'Network error');
  } finally {
    stopWaitingMusic(); // Stop waiting music
    hideTyping();
    setLoading(false);
    enableInput();
    messageInput.focus();
  }
});

// Allow Enter to send (already handled by form submit, but for completeness)
messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.dispatchEvent(new Event('submit'));
  }
});
