import playSound from 'play-sound';

const player = playSound();

// Play the file
player.play('out-adv-4.mp3', (err) => {
  if (err) {
    console.error("Error playing file:", err);
  } else {
    console.log("Finished playing!");
  }
});
