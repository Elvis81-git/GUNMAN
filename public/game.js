// Game client connection setup
const socket = io();

// Canvas & Context
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Offscreen Canvas for lighting/flashlight masks
const lightCanvas = document.createElement('canvas');
const lightCtx = lightCanvas.getContext('2d');

// DOM Elements
const lobbyScreen = document.getElementById('lobby-screen');
const gameScreen = document.getElementById('game-screen');
const nicknameInput = document.getElementById('nickname');
const roomCodeInput = document.getElementById('room-code');
const btnQuickJoin = document.getElementById('btn-quick-join');
const btnJoinRoom = document.getElementById('btn-join-room');
const roomsListDiv = document.getElementById('rooms-list');
const currentRoomIdSpan = document.getElementById('current-room-id');
const leaderboardList = document.getElementById('leaderboard-list');
const announcementOverlay = document.getElementById('announcement-overlay');
const winnerText = document.getElementById('winner-text');
const countdownText = document.getElementById('countdown-text');
const killFeed = document.getElementById('kill-feed');

// HUD info
const healthBar = document.getElementById('health-bar');
const healthVal = document.getElementById('health-val');
const hudWeaponName = document.getElementById('hud-weapon-name');
const hudAmmoVal = document.getElementById('hud-ammo-val');
const hudReserveVal = document.getElementById('hud-reserve-val');
const reloadIndicator = document.getElementById('reload-indicator-screen');

// Game State Variables
let myId = null;
let currentRoomId = null;
let grid = [];
let roomsList = [];
let players = {};
let bullets = [];
let weaponDrops = [];
let camera = { x: 0, y: 0 };
let localPlayer = {
  x: 0,
  y: 0,
  angle: 0,
  health: 100,
  activeWeapon: 'pistol',
  ammo: 7,
  weaponReserve: Infinity,
  reloading: false
};

// Map & Asset sizing constants
const TILE_SIZE = 80;
const PLAYER_RADIUS = 18;
const LIGHT_RADIUS = 180; // 5 body lengths (approx. 180px)

// Key inputs
const keys = { w: false, a: false, s: false, d: false, r: false };
let mouse = { x: 0, y: 0 };
let isShooting = false;
let lastShotTime = 0;

// Particle System
const particles = [];
const bloodStains = [];

// Screen Shake
let screenShakeAmount = 0;

// Web Audio API Sound Synthesizer
let audioCtx = null;

function initAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playSound(type) {
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  const time = audioCtx.currentTime;

  try {
    if (type === 'shoot_pistol') {
      // Noise buffer for gunshot texture
      const bufferSize = audioCtx.sampleRate * 0.15; // 0.15s
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      // Filter to shape noise
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1000, time);
      filter.frequency.exponentialRampToValueAtTime(100, time + 0.12);

      // Sine tone oscillator for base pop
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(350, time);
      osc.frequency.exponentialRampToValueAtTime(80, time + 0.1);

      // Gain controls
      const gainNoise = audioCtx.createGain();
      gainNoise.gain.setValueAtTime(0.4, time);
      gainNoise.gain.exponentialRampToValueAtTime(0.01, time + 0.12);

      const gainOsc = audioCtx.createGain();
      gainOsc.gain.setValueAtTime(0.6, time);
      gainOsc.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

      // Connect noise path
      noise.connect(filter);
      filter.connect(gainNoise);
      gainNoise.connect(audioCtx.destination);

      // Connect sine path
      osc.connect(gainOsc);
      gainOsc.connect(audioCtx.destination);

      noise.start(time);
      osc.start(time);
      noise.stop(time + 0.15);
      osc.stop(time + 0.15);

    } else if (type === 'shoot_smg') {
      // Similar to pistol but shorter, sharper, slightly higher pitch
      const bufferSize = audioCtx.sampleRate * 0.08;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1200, time);
      filter.frequency.exponentialRampToValueAtTime(150, time + 0.07);

      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(450, time);
      osc.frequency.exponentialRampToValueAtTime(120, time + 0.06);

      const gainNoise = audioCtx.createGain();
      gainNoise.gain.setValueAtTime(0.3, time);
      gainNoise.gain.exponentialRampToValueAtTime(0.01, time + 0.08);

      const gainOsc = audioCtx.createGain();
      gainOsc.gain.setValueAtTime(0.4, time);
      gainOsc.gain.exponentialRampToValueAtTime(0.01, time + 0.06);

      noise.connect(filter);
      filter.connect(gainNoise);
      gainNoise.connect(audioCtx.destination);

      osc.connect(gainOsc);
      gainOsc.connect(audioCtx.destination);

      noise.start(time);
      osc.start(time);
      noise.stop(time + 0.08);
      osc.stop(time + 0.08);

    } else if (type === 'shoot_shotgun') {
      // Deeper, louder burst (shotgun blast)
      const bufferSize = audioCtx.sampleRate * 0.3;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(800, time);
      filter.frequency.exponentialRampToValueAtTime(50, time + 0.25);

      const osc = audioCtx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, time);
      osc.frequency.exponentialRampToValueAtTime(40, time + 0.2);

      const gainNoise = audioCtx.createGain();
      gainNoise.gain.setValueAtTime(0.8, time);
      gainNoise.gain.exponentialRampToValueAtTime(0.01, time + 0.28);

      const gainOsc = audioCtx.createGain();
      gainOsc.gain.setValueAtTime(0.9, time);
      gainOsc.gain.exponentialRampToValueAtTime(0.01, time + 0.18);

      noise.connect(filter);
      filter.connect(gainNoise);
      gainNoise.connect(audioCtx.destination);

      osc.connect(gainOsc);
      gainOsc.connect(audioCtx.destination);

      noise.start(time);
      osc.start(time);
      noise.stop(time + 0.3);
      osc.stop(time + 0.3);

    } else if (type === 'knife_slash') {
      // Whoosh sound (noise pitch sweep)
      const bufferSize = audioCtx.sampleRate * 0.15;
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1500, time);
      filter.frequency.exponentialRampToValueAtTime(400, time + 0.12);

      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.25, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.14);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      noise.start(time);
      noise.stop(time + 0.15);

    } else if (type === 'reload') {
      // Two clicks (insert clip + lock slide)
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, time);
      osc.frequency.setValueAtTime(600, time + 0.15);
      
      gain.gain.setValueAtTime(0.15, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.08);
      gain.gain.setValueAtTime(0.15, time + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.23);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.3);

    } else if (type === 'pickup') {
      // Double beep going up
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, time); // D5
      osc.frequency.setValueAtTime(880, time + 0.08); // A5

      gain.gain.setValueAtTime(0.12, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.22);

    } else if (type === 'hit') {
      // Dull synth thud
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, time);
      osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);

      gain.gain.setValueAtTime(0.2, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.12);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.15);

    } else if (type === 'death') {
      // Pitch drop base + distortion noise
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150, time);
      osc.frequency.linearRampToValueAtTime(30, time + 0.5);

      gain.gain.setValueAtTime(0.4, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.5);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.55);
    }
  } catch (e) {
    console.error("Audio Synthesis error", e);
  }
}

// Mobile Device Check
function isMobileDevice() {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (window.innerWidth <= 768);
}

// Adjust Canvas sizing
function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  lightCanvas.width = canvas.width;
  lightCanvas.height = canvas.height;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Initial Rooms Listing Query
socket.emit('getRoomsList');
setInterval(() => {
  if (lobbyScreen.style.display !== 'none') {
    socket.emit('getRoomsList');
  }
}, 3000);

socket.on('roomsList', (list) => {
  roomsList = list;
  roomsListDiv.innerHTML = '';
  if (list.length === 0) {
    roomsListDiv.innerHTML = '<div class="no-rooms">目前沒有進行中的房間，點擊上方按鈕建立！</div>';
    return;
  }
  list.forEach(room => {
    const item = document.createElement('div');
    item.className = 'room-item';
    item.innerHTML = `
      <span class="room-id">${room.id}</span>
      <span class="room-count">${room.playerCount} 人在線 (${room.state === 'active' ? '戰鬥中' : '等待'})</span>
    `;
    item.onclick = () => {
      initAudio();
      const nick = nicknameInput.value.trim();
      socket.emit('joinRoom', { nickname: nick, roomId: room.id });
    };
    roomsListDiv.appendChild(item);
  });
});

// Lobby Button Events
btnQuickJoin.onclick = () => {
  initAudio();
  const nick = nicknameInput.value.trim();
  socket.emit('joinRoom', { nickname: nick, roomId: '' });
};

btnJoinRoom.onclick = () => {
  initAudio();
  const nick = nicknameInput.value.trim();
  const code = roomCodeInput.value.trim().toUpperCase();
  if (code.length > 0) {
    socket.emit('joinRoom', { nickname: nick, roomId: code });
  }
};

// Handlers for joined room init
socket.on('initGame', (data) => {
  myId = data.playerId;
  currentRoomId = data.roomId;
  grid = data.grid;
  weaponDrops = data.weapons;
  players = data.players;

  const me = players[myId];
  if (me) {
    localPlayer.x = me.x;
    localPlayer.y = me.y;
    localPlayer.angle = me.angle;
    localPlayer.health = me.health;
    localPlayer.activeWeapon = me.activeWeapon;
    localPlayer.ammo = me.ammo;
    localPlayer.weaponReserve = me.weaponReserve;
    localPlayer.reloading = me.reloading;
  }

  // UI transition
  lobbyScreen.style.display = 'none';
  gameScreen.style.display = 'block';
  currentRoomIdSpan.innerText = currentRoomId;
  resizeCanvas();

  // Reset local lists
  particles.length = 0;
  bloodStains.length = 0;
  announcementOverlay.style.display = 'none';

  // Request Animation Loop
  requestAnimationFrame(gameLoop);
});

socket.on('playerJoined', (player) => {
  players[player.id] = player;
  showKillMessage(`${player.nickname} 進入了競技場`, '#00cec9');
});

socket.on('playerLeft', (pId) => {
  if (players[pId]) {
    showKillMessage(`${players[pId].nickname} 離開了房間`, '#8888aa');
    delete players[pId];
  }
});

// Update state broadcast from server
socket.on('gameState', (data) => {
  bullets = data.bullets;
  
  // Interpolate other players, update health
  Object.keys(data.players).forEach(id => {
    if (players[id]) {
      // Sync stats
      players[id].health = data.players[id].health;
      players[id].isDead = data.players[id].isDead;
      players[id].activeWeapon = data.players[id].activeWeapon;
      players[id].ammo = data.players[id].ammo;
      players[id].reloading = data.players[id].reloading;
      players[id].kills = data.players[id].kills;
      players[id].deaths = data.players[id].deaths;

      if (id !== myId) {
        // Interpolate position smoothly
        players[id].x = players[id].x * 0.4 + data.players[id].x * 0.6;
        players[id].y = players[id].y * 0.4 + data.players[id].y * 0.6;
        players[id].angle = players[id].angle * 0.4 + data.players[id].angle * 0.6;
      }
    } else {
      players[id] = data.players[id];
    }
  });

  // Remove players no longer in server listing
  Object.keys(players).forEach(id => {
    if (!data.players[id]) {
      delete players[id];
    }
  });

  // Sync HUD info for local player
  const me = players[myId];
  if (me) {
    localPlayer.health = me.health;
    localPlayer.activeWeapon = me.activeWeapon;
    localPlayer.ammo = me.ammo;
    localPlayer.weaponReserve = me.weaponReserve;
    localPlayer.reloading = me.reloading;

    // Update health HUD
    healthBar.style.width = `${Math.max(0, me.health)}%`;
    healthVal.innerText = Math.max(0, me.health);

    // Update weapon text
    let wName = '手槍';
    let reserve = '∞';
    if (me.activeWeapon === 'smg') {
      wName = '衝鋒槍 (SMG)';
      reserve = me.weaponReserve;
    } else if (me.activeWeapon === 'shotgun') {
      wName = '霰彈槍 (Shotgun)';
      reserve = me.weaponReserve;
    } else if (me.activeWeapon === 'knife') {
      wName = '軍刀 (Knife)';
      reserve = '—';
    }

    hudWeaponName.innerText = wName;
    hudAmmoVal.innerText = me.activeWeapon === 'knife' ? '—' : me.ammo;
    hudReserveVal.innerText = reserve;

    // Set styling of health bar based on value
    if (me.health <= 30) {
      healthBar.style.background = 'linear-gradient(90deg, #d63031, #ff7675)';
    } else {
      healthBar.style.background = 'linear-gradient(90deg, #e74c3c, #ff7675)';
    }
  }

  // Re-build leaderboard
  updateLeaderboard();
});

// Weapon pickup response
socket.on('weaponPickedUp', (data) => {
  weaponDrops = data.weapons;
  if (data.playerId === myId) {
    playSound('pickup');
    showKillMessage(`你拾取了 [${data.weaponType.toUpperCase()}]`, '#2ecc71');
  } else if (players[data.playerId]) {
    showKillMessage(`${players[data.playerId].nickname} 拾取了 [${data.weaponType.toUpperCase()}]`, '#a0a0c0');
  }
});

// Auto switched back to pistol
socket.on('weaponAutoSwitched', (data) => {
  showKillMessage(`武器彈藥耗盡，切換回 [手槍]`, '#e67e22');
});

// Handle reload feedbacks
socket.on('playerReloading', (data) => {
  if (players[data.playerId]) {
    players[data.playerId].reloading = true;
    if (data.playerId === myId) {
      playSound('reload');
      reloadIndicator.style.display = 'block';
    }
  }
});

socket.on('playerReloaded', (data) => {
  if (players[data.playerId]) {
    players[data.playerId].reloading = false;
    players[data.playerId].ammo = data.ammo;
    if (data.playerId === myId) {
      reloadIndicator.style.display = 'none';
    }
  }
});

// Action audio / visual triggers
socket.on('playerFired', (data) => {
  if (data.playerId === myId) {
    screenShakeAmount = Math.max(screenShakeAmount, data.weapon === 'shotgun' ? 14 : 5);
  }

  // Play audio
  if (data.weapon === 'pistol') playSound('shoot_pistol');
  else if (data.weapon === 'smg') playSound('shoot_smg');
  else if (data.weapon === 'shotgun') playSound('shoot_shotgun');

  // Add bullet casing particle on fired player
  const shooter = players[data.playerId];
  if (shooter && data.weapon !== 'knife') {
    // Eject shell casing
    spawnCasing(shooter.x, shooter.y, shooter.angle);
  }
});

socket.on('knifeSlash', (data) => {
  playSound('knife_slash');
  // Visual swipe
  spawnSlashParticle(data.x, data.y, data.angle, data.ownerId === myId ? '#fff' : '#e74c3c');
});

socket.on('playerHit', (data) => {
  if (data.victimId === myId) {
    playSound('hit');
    screenShakeAmount = 18;
  }
  // Spawn blood splatter
  spawnBloodSplatter(data.x, data.y, data.dirX, data.dirY);
});

socket.on('playerKilled', (data) => {
  playSound('death');
  showKillMessage(`💀 ${data.killerName} 擊敗了 ${data.victimName}`, '#ff7675');
});

socket.on('bulletHitWall', (data) => {
  // Spawn wall sparks
  spawnSparks(data.x, data.y);
});

socket.on('roundFinished', (data) => {
  winnerText.innerText = `獲勝者: ${data.winner}`;
  announcementOverlay.style.display = 'block';
});

socket.on('resetCountdown', (count) => {
  countdownText.innerText = `下一局將在 ${count} 秒後開始...`;
});

socket.on('roundStarted', (data) => {
  grid = data.grid;
  weaponDrops = data.weapons;
  players = data.players;
  bullets = [];
  bloodStains.length = 0;
  particles.length = 0;
  
  announcementOverlay.style.display = 'none';
  reloadIndicator.style.display = 'none';

  const me = players[myId];
  if (me) {
    localPlayer.x = me.x;
    localPlayer.y = me.y;
    localPlayer.angle = me.angle;
    localPlayer.health = me.health;
    localPlayer.activeWeapon = me.activeWeapon;
    localPlayer.ammo = me.ammo;
    localPlayer.weaponReserve = me.weaponReserve;
    localPlayer.reloading = me.reloading;
  }
});

socket.on('playerRespawned', (data) => {
  if (data.playerId === myId) {
    localPlayer.x = data.x;
    localPlayer.y = data.y;
    localPlayer.health = 100;
    localPlayer.activeWeapon = 'pistol';
    localPlayer.ammo = 7;
    localPlayer.weaponReserve = Infinity;
    localPlayer.reloading = false;

    // Reset HUD visuals
    healthBar.style.width = '100%';
    healthVal.innerText = 100;
    reloadIndicator.style.display = 'none';
    showKillMessage('你已在安全點復活！', '#00cec9');
  }
});

// Update Leaderboard UI
function updateLeaderboard() {
  const sorted = Object.values(players).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  leaderboardList.innerHTML = '';
  sorted.slice(0, 5).forEach(p => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span class="leaderboard-name" style="color: ${p.color}; font-weight: bold;">${p.nickname}</span>
      <span class="leaderboard-score">${p.kills} 殺 / ${p.deaths} 死</span>
    `;
    leaderboardList.appendChild(li);
  });
}

// Print Message to Kill Feed
function showKillMessage(msg, color) {
  const div = document.createElement('div');
  div.className = 'kill-message';
  div.style.borderLeftColor = color;
  div.innerText = msg;
  killFeed.appendChild(div);
  setTimeout(() => {
    div.style.animation = 'slideIn 0.3s reverse ease-out forwards';
    setTimeout(() => div.remove(), 300);
  }, 4000);
}

// Keyboard Input Event Listeners
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'r'].includes(key)) {
    keys[key] = true;
  }
});

window.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'r'].includes(key)) {
    keys[key] = false;
  }
});

// Mouse Tracking for Aiming & Shooting
window.addEventListener('mousemove', (e) => {
  if (lobbyScreen.style.display === 'none') {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  }
});

window.addEventListener('mousedown', (e) => {
  if (lobbyScreen.style.display === 'none' && e.button === 0) {
    isShooting = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (lobbyScreen.style.display === 'none' && e.button === 0) {
    isShooting = false;
  }
});

// --- MOBILE TOUCH CONTROLS LOGIC (Virtual Joystick & Buttons) ---
let joystick = {
  active: false,
  identifier: null,
  startX: 0,
  startY: 0,
  curX: 0,
  curY: 0,
  vx: 0, // movement X (-1 to 1)
  vy: 0  // movement Y (-1 to 1)
};

const joystickOuter = document.querySelector('.joystick-outer');
const joystickKnob = document.querySelector('.joystick-knob');
const btnShootMobile = document.getElementById('btn-shoot-mobile');
const btnReloadMobile = document.getElementById('btn-reload-mobile');
const joystickZone = document.getElementById('joystick-zone');

// Handle joystick touches
joystickZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (joystick.active) return;
  
  const touch = e.changedTouches[0];
  const rect = joystickOuter.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  joystick.active = true;
  joystick.identifier = touch.identifier;
  joystick.startX = centerX;
  joystick.startY = centerY;
  joystick.curX = touch.clientX;
  joystick.curY = touch.clientY;

  updateJoystickKnob();
}, { passive: false });

joystickZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (!joystick.active) return;

  for (let i = 0; i < e.touches.length; i++) {
    const touch = e.touches[i];
    if (touch.identifier === joystick.identifier) {
      joystick.curX = touch.clientX;
      joystick.curY = touch.clientY;
      break;
    }
  }

  updateJoystickKnob();
}, { passive: false });

function handleJoystickEnd(e) {
  if (!joystick.active) return;
  
  let touchEnded = false;
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === joystick.identifier) {
      touchEnded = true;
      break;
    }
  }

  if (touchEnded) {
    joystick.active = false;
    joystick.identifier = null;
    joystick.vx = 0;
    joystick.vy = 0;
    joystickKnob.style.transform = 'translate(0px, 0px)';
  }
}

joystickZone.addEventListener('touchend', handleJoystickEnd);
joystickZone.addEventListener('touchcancel', handleJoystickEnd);

function updateJoystickKnob() {
  const maxDistance = 45; // clamp bounds
  let dx = joystick.curX - joystick.startX;
  let dy = joystick.curY - joystick.startY;
  const dist = Math.hypot(dx, dy);

  if (dist > maxDistance) {
    dx = (dx / dist) * maxDistance;
    dy = (dy / dist) * maxDistance;
  }

  joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;

  // Normalized outputs
  joystick.vx = dx / maxDistance;
  joystick.vy = dy / maxDistance;

  // Face movement angle on mobile if moving
  if (Math.hypot(joystick.vx, joystick.vy) > 0.15) {
    localPlayer.angle = Math.atan2(joystick.vy, joystick.vx);
  }
}

// Mobile shoot & reload buttons
btnShootMobile.addEventListener('touchstart', (e) => {
  e.preventDefault();
  isShooting = true;
}, { passive: false });

btnShootMobile.addEventListener('touchend', (e) => {
  e.preventDefault();
  isShooting = false;
}, { passive: false });

btnReloadMobile.addEventListener('touchstart', (e) => {
  e.preventDefault();
  keys.r = true;
}, { passive: false });

btnReloadMobile.addEventListener('touchend', (e) => {
  e.preventDefault();
  keys.r = false;
}, { passive: false });

// --- PHYSICS COLLISION ---
function checkWallCollision(x, y, radius) {
  if (grid.length === 0) return false;
  const left = Math.floor((x - radius) / TILE_SIZE);
  const right = Math.floor((x + radius) / TILE_SIZE);
  const top = Math.floor((y - radius) / TILE_SIZE);
  const bottom = Math.floor((y + radius) / TILE_SIZE);

  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      if (r >= 0 && r < grid.length && c >= 0 && c < grid[0].length) {
        if (grid[r][c] === 1) {
          return true; // Colliding with wall
        }
      } else {
        return true; // Out of bounds
      }
    }
  }
  return false;
}

// 2D Raycast Line stepping for Lighting fog of war
function castLightingRay(startX, startY, angle) {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  
  let x = startX;
  let y = startY;
  const maxDist = LIGHT_RADIUS;
  const step = 6; // step check density in pixels (6px balances speed & visual precision)

  for (let d = 0; d < maxDist; d += step) {
    x = startX + cos * d;
    y = startY + sin * d;

    const tx = Math.floor(x / TILE_SIZE);
    const ty = Math.floor(y / TILE_SIZE);

    if (ty < 0 || ty >= grid.length || tx < 0 || tx >= grid[0].length || grid[ty][tx] === 1) {
      return { x, y, dist: d };
    }
  }
  return { x: startX + cos * maxDist, y: startY + sin * maxDist, dist: maxDist };
}

// --- PARTICLE GENERATION HANDLERS ---
function spawnSparks(x, y) {
  for (let i = 0; i < 5; i++) {
    particles.push({
      type: 'spark',
      x, y,
      vx: (Math.random() - 0.5) * 6,
      vy: (Math.random() - 0.5) * 6,
      color: '#f1c40f',
      size: Math.random() * 2 + 1,
      life: 1.0,
      decay: Math.random() * 0.08 + 0.04
    });
  }
}

function spawnCasing(x, y, angle) {
  const shootDirection = angle + Math.PI; // back-right eject
  const casingAngle = shootDirection + (Math.random() - 0.5) * 0.5;
  const speed = Math.random() * 2 + 2;

  particles.push({
    type: 'casing',
    x, y,
    vx: Math.cos(casingAngle) * speed,
    vy: Math.sin(casingAngle) * speed,
    angle: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.3,
    color: '#e67e22',
    life: 1.0,
    decay: 0.015 // stays visible on floor for a while
  });
}

function spawnSlashParticle(x, y, angle, color) {
  particles.push({
    type: 'slash',
    x, y,
    angle,
    color,
    life: 1.0,
    decay: 0.12 // fast swipe vanish
  });
}

function spawnBloodSplatter(x, y, dx, dy) {
  // Blood Splatter particles flying
  for (let i = 0; i < 10; i++) {
    const angle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.8;
    const speed = Math.random() * 5 + 2;
    particles.push({
      type: 'blood',
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: '#d63031',
      size: Math.random() * 3 + 2,
      life: 1.0,
      decay: Math.random() * 0.04 + 0.02
    });
  }

  // Draw permanent stain under hit position
  bloodStains.push({
    x: x + (Math.random() - 0.5) * 10,
    y: y + (Math.random() - 0.5) * 10,
    size: Math.random() * 8 + 6,
    opacity: 0.7
  });
}

// --- MAIN GAME LOOP (UPDATES & RENDERS) ---
function gameLoop() {
  if (lobbyScreen.style.display !== 'none') return; // Exit if lobby active

  updatePhysics();
  renderGame();

  requestAnimationFrame(gameLoop);
}

function updatePhysics() {
  const me = players[myId];
  if (!me || me.isDead) return;

  // 1. Movement Calculations
  let dx = 0;
  let dy = 0;
  const baseSpeed = 3.5;

  if (joystick.active) {
    // Joystick Touch Controls
    dx = joystick.vx * baseSpeed;
    dy = joystick.vy * baseSpeed;
  } else {
    // Desktop Keyboards Controls
    if (keys.w) dy -= baseSpeed;
    if (keys.s) dy += baseSpeed;
    if (keys.a) dx -= baseSpeed;
    if (keys.d) dx += baseSpeed;

    // Align movement vector
    if (dx !== 0 && dy !== 0) {
      dx *= 0.7071;
      dy *= 0.7071;
    }
  }

  // Axis-aligned sliding collisions
  if (dx !== 0) {
    const testX = localPlayer.x + dx;
    if (!checkWallCollision(testX, localPlayer.y, PLAYER_RADIUS)) {
      localPlayer.x = testX;
    }
  }
  if (dy !== 0) {
    const testY = localPlayer.y + dy;
    if (!checkWallCollision(localPlayer.x, testY, PLAYER_RADIUS)) {
      localPlayer.y = testY;
    }
  }

  // 2. Mouse Aiming Direction (For Desktop)
  if (!isMobileDevice() && !joystick.active) {
    const relMouseX = mouse.x - (canvas.width / 2);
    const relMouseY = mouse.y - (canvas.height / 2);
    localPlayer.angle = Math.atan2(relMouseY, relMouseX);
  }

  // Check weapon switch triggers
  if (me.activeWeapon !== localPlayer.activeWeapon) {
    localPlayer.activeWeapon = me.activeWeapon;
  }

  // 3. Firing weapon tick
  const now = Date.now();
  const weaponStats = {
    pistol: { cooldown: 400 },
    smg: { cooldown: 120 },
    shotgun: { cooldown: 800 },
    knife: { cooldown: 500 }
  }[localPlayer.activeWeapon];

  if (isShooting && now - lastShotTime >= weaponStats.cooldown && !me.reloading && me.ammo > 0) {
    socket.emit('shoot', { angle: localPlayer.angle });
    lastShotTime = now;
  }

  // 4. Reloading check
  if (keys.r && !me.reloading && localPlayer.activeWeapon !== 'knife' && me.ammo < (localPlayer.activeWeapon === 'smg' ? 30 : localPlayer.activeWeapon === 'shotgun' ? 5 : 7)) {
    socket.emit('reload');
  }

  // 5. Weapon ground pickup check
  weaponDrops.forEach(w => {
    const dist = Math.hypot(localPlayer.x - w.x, localPlayer.y - w.y);
    // Collision range player radius + weapon drop range (~25px)
    if (dist < PLAYER_RADIUS + 15) {
      // Don't auto pickup same weapon if we already have it with full ammo
      if (localPlayer.activeWeapon !== w.type || me.ammo < (w.type === 'smg' ? 30 : 5)) {
        socket.emit('pickupWeapon', { weaponId: w.id });
      }
    }
  });

  // 6. Send input state update to server
  socket.emit('updateInput', {
    x: localPlayer.x,
    y: localPlayer.y,
    angle: localPlayer.angle
  });

  // Synchronize localPlayer state to the rendering state immediately
  me.x = localPlayer.x;
  me.y = localPlayer.y;
  me.angle = localPlayer.angle;

  // Decay Screen Shake
  if (screenShakeAmount > 0) {
    screenShakeAmount *= 0.88;
    if (screenShakeAmount < 0.2) screenShakeAmount = 0;
  }

  // Update visual client-side particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    
    if (p.type === 'spark' || p.type === 'blood') {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
    } else if (p.type === 'casing') {
      p.x += p.vx;
      p.y += p.vy;
      p.angle += p.vRot;
      p.vx *= 0.9; // friction slowing
      p.vy *= 0.9;
      p.life -= p.decay;
    } else if (p.type === 'slash') {
      p.life -= p.decay;
    }

    if (p.life <= 0) {
      particles.splice(i, 1);
    }
  }
}

function renderGame() {
  ctx.save();

  // Clear Canvas (Dark)
  ctx.fillStyle = '#020205';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const me = players[myId];
  if (!me) {
    ctx.restore();
    return;
  }

  // Camera settings (follow player)
  camera.x = localPlayer.x - canvas.width / 2;
  camera.y = localPlayer.y - canvas.height / 2;

  // Apply Screen Shake
  if (screenShakeAmount > 0) {
    const dx = (Math.random() - 0.5) * screenShakeAmount;
    const dy = (Math.random() - 0.5) * screenShakeAmount;
    ctx.translate(dx, dy);
  }

  // --- 1. RENDER WORLD BACKGROUND & WALLS ---
  // We render visible elements first. The flashlight shadow layer will mask them.
  drawMap();
  drawBloodStains();
  drawWeaponsOnFloor();

  // Draw other player characters
  Object.keys(players).forEach(id => {
    const p = players[id];
    if (p.isDead) return;
    drawPlayer(p);
  });

  // Draw Bullet trajectories
  bullets.forEach(b => {
    drawBullet(b);
  });

  // Render client-side particle systems (sparks, casings, blood bursts)
  drawParticles();

  // --- 2. RENDER SHADOW LAYER & FLASHLIGHT MASK ---
  renderFlashlightMask();

  ctx.restore();
}

// Draw procedural grid map
function drawMap() {
  if (grid.length === 0) return;
  const startCol = Math.max(0, Math.floor(camera.x / TILE_SIZE));
  const endCol = Math.min(grid[0].length - 1, Math.floor((camera.x + canvas.width) / TILE_SIZE));
  const startRow = Math.max(0, Math.floor(camera.y / TILE_SIZE));
  const endRow = Math.min(grid.length - 1, Math.floor((camera.y + canvas.height) / TILE_SIZE));

  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const x = c * TILE_SIZE - camera.x;
      const y = r * TILE_SIZE - camera.y;

      if (grid[r][c] === 1) {
        // Wall Tile
        ctx.fillStyle = '#1c1e24';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        
        // Wall borders
        ctx.strokeStyle = '#2d323f';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);

        // Tech neon lines inside walls
        ctx.strokeStyle = 'rgba(0, 206, 201, 0.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 5);
        ctx.lineTo(x + TILE_SIZE - 5, y + TILE_SIZE - 5);
        ctx.stroke();
      } else {
        // Empty Tile Grid lines
        ctx.strokeStyle = '#0a0a10';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
      }
    }
  }
}

// Draw static bloodstain canvas elements
function drawBloodStains() {
  bloodStains.forEach(s => {
    ctx.fillStyle = `rgba(186, 220, 88, ${s.opacity})`; // Custom dark thinned red blood stain
    ctx.fillStyle = `rgba(214, 48, 49, ${s.opacity})`;
    ctx.beginPath();
    ctx.arc(s.x - camera.x, s.y - camera.y, s.size, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Draw weapons laying on map floors
function drawWeaponsOnFloor() {
  weaponDrops.forEach(w => {
    const x = w.x - camera.x;
    const y = w.y - camera.y;

    // Draw glowing back ring
    ctx.shadowBlur = 10;
    let color = '#fff';
    let label = 'GUN';
    if (w.type === 'smg') {
      color = '#3498db';
      label = 'SMG';
    } else if (w.type === 'shotgun') {
      color = '#e67e22';
      label = 'SG';
    } else if (w.type === 'knife') {
      color = '#e74c3c';
      label = 'KNIFE';
    }
    ctx.shadowColor = color;
    ctx.fillStyle = `rgba(${color === '#3498db' ? '52,152,219' : color === '#e67e22' ? '230,126,34' : '231,76,60'}, 0.2)`;

    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Reset shadow
    ctx.shadowBlur = 0;

    // Inner icon / text label
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y);
  });
}

// Draw players top-down circular avatar
function drawPlayer(player) {
  const x = player.x - camera.x;
  const y = player.y - camera.y;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(player.angle);

  // Player body circle
  ctx.fillStyle = player.color;
  ctx.shadowBlur = 8;
  ctx.shadowColor = player.color;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0; // reset shadow

  // Body outline
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw weapon muzzle direction pointer
  ctx.fillStyle = '#95a5a6';
  if (player.activeWeapon === 'knife') {
    // Draw knife blade forward
    ctx.fillRect(PLAYER_RADIUS - 4, -2, 10, 4);
    ctx.fillStyle = '#bdc3c7';
    ctx.beginPath();
    ctx.moveTo(PLAYER_RADIUS + 6, -2);
    ctx.lineTo(PLAYER_RADIUS + 12, 0);
    ctx.lineTo(PLAYER_RADIUS + 6, 2);
    ctx.fill();
  } else if (player.activeWeapon === 'shotgun') {
    // Shotgun dual barrel
    ctx.fillRect(PLAYER_RADIUS - 2, -5, 14, 4);
    ctx.fillRect(PLAYER_RADIUS - 2, 1, 14, 4);
  } else if (player.activeWeapon === 'smg') {
    // SMG barrel + stock extensions
    ctx.fillRect(PLAYER_RADIUS - 2, -3, 16, 6);
  } else {
    // Pistol barrel
    ctx.fillRect(PLAYER_RADIUS - 2, -2, 10, 4);
  }

  // Draw flashlight beam cone (from player facing out)
  if (player.id === myId) {
    const fld = ctx.createRadialGradient(0, 0, PLAYER_RADIUS, 0, 0, LIGHT_RADIUS);
    fld.addColorStop(0, 'rgba(255, 255, 240, 0.15)');
    fld.addColorStop(0.3, 'rgba(255, 255, 240, 0.08)');
    fld.addColorStop(1, 'rgba(255, 255, 240, 0)');
    ctx.fillStyle = fld;
    
    ctx.beginPath();
    ctx.moveTo(PLAYER_RADIUS, 0);
    // Draw a thin arc pointing forward (35 degrees)
    ctx.arc(0, 0, LIGHT_RADIUS, -0.32, 0.32);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  // Name & Health text indicators (Render above players)
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px Noto Sans TC, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(player.nickname, x, y - PLAYER_RADIUS - 16);

  // Health mini-bar above player
  const barW = 32;
  const barH = 4;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(x - barW / 2, y - PLAYER_RADIUS - 10, barW, barH);
  ctx.fillStyle = player.health > 30 ? '#2ecc71' : '#e74c3c';
  ctx.fillRect(x - barW / 2, y - PLAYER_RADIUS - 10, barW * (Math.max(0, player.health) / 100), barH);

  // Reloading popup visual state text
  if (player.reloading) {
    ctx.fillStyle = '#3498db';
    ctx.font = 'bold 9px Orbitron, sans-serif';
    ctx.fillText('RELOADING', x, y - PLAYER_RADIUS - 24);
  }
}

// Draw bullet projectiles
function drawBullet(b) {
  const x = b.x - camera.x;
  const y = b.y - camera.y;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.angle);

  // Neon bullet glows
  const stats = {
    pistol: { color: '#f1c40f', size: 6 },
    smg: { color: '#00cec9', size: 5 },
    shotgun: { color: '#e67e22', size: 4 }
  }[b.weapon] || { color: '#fff', size: 4 };

  ctx.shadowBlur = 8;
  ctx.shadowColor = stats.color;
  ctx.fillStyle = '#fff'; // Bright bullet core
  ctx.fillRect(-stats.size, -1.5, stats.size * 2, 3);
  ctx.strokeStyle = stats.color;
  ctx.lineWidth = 1;
  ctx.strokeRect(-stats.size, -1.5, stats.size * 2, 3);

  ctx.restore();
}

// Draw client-side visual particles
function drawParticles() {
  particles.forEach(p => {
    if (p.type === 'spark') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - camera.x, p.y - camera.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'blood') {
      ctx.fillStyle = `rgba(214, 48, 49, ${p.life})`;
      ctx.beginPath();
      ctx.arc(p.x - camera.x, p.y - camera.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'casing') {
      ctx.save();
      ctx.translate(p.x - camera.x, p.y - camera.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = `rgba(230, 126, 34, ${p.life})`; // fade
      ctx.fillRect(-3, -1, 6, 2);
      ctx.restore();
    } else if (p.type === 'slash') {
      ctx.save();
      ctx.translate(p.x - camera.x, p.y - camera.y);
      ctx.rotate(p.angle);
      
      // Semi-transparent arc representing slash direction
      ctx.strokeStyle = `rgba(255, 255, 255, ${p.life * 0.7})`;
      if (p.color === '#e74c3c') ctx.strokeStyle = `rgba(231, 76, 60, ${p.life * 0.7})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 45, -0.6, 0.6); // swing sweep arc
      ctx.stroke();

      ctx.restore();
    }
  });
}

// --- 3. FLASHLIGHT RAYCAST LIGHTING ENGINE ---
function renderFlashlightMask() {
  // 1. Clear offscreen light mask buffer (solid dark fog)
  lightCtx.fillStyle = 'rgba(0, 0, 0, 0.985)';
  lightCtx.fillRect(0, 0, canvas.width, canvas.height);

  // 2. Raycast to cut out the flashlight visibility field
  lightCtx.globalCompositeOperation = 'destination-out';
  lightCtx.fillStyle = 'white';
  
  lightCtx.beginPath();
  const numRays = 180; // ray densities (180 balances smoothness and speed)
  const steps = [];

  for (let i = 0; i < numRays; i++) {
    const angle = (i / numRays) * Math.PI * 2;
    const hit = castLightingRay(localPlayer.x, localPlayer.y, angle);
    steps.push(hit);
  }

  // Draw polygon from player's camera-relative offset to each ray collision point
  if (steps.length > 0) {
    lightCtx.moveTo(localPlayer.x - camera.x, localPlayer.y - camera.y);
    steps.forEach(hit => {
      lightCtx.lineTo(hit.x - camera.x, hit.y - camera.y);
    });
    lightCtx.lineTo(steps[0].x - camera.x, steps[0].y - camera.y);
  }
  lightCtx.closePath();
  lightCtx.fill();

  // 3. Render a radial gradient around the player to smoothly fade light to darkness
  lightCtx.globalCompositeOperation = 'source-over';
  const playerScreenX = localPlayer.x - camera.x;
  const playerScreenY = localPlayer.y - camera.y;

  // Radial gradient: center is completely transparent (clear flashlight view),
  // edges blend to solid black (fade out)
  const grad = lightCtx.createRadialGradient(
    playerScreenX, playerScreenY, PLAYER_RADIUS,
    playerScreenX, playerScreenY, LIGHT_RADIUS
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.3)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.7)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.99)');

  lightCtx.fillStyle = grad;
  lightCtx.fillRect(0, 0, canvas.width, canvas.height);

  // 4. Draw completed light-masked fog overlay onto the main rendering canvas
  ctx.drawImage(lightCanvas, 0, 0);
}
