const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;

// Serve static assets from public folder
app.use(express.static(path.join(__dirname, 'public')));

// Game Constants
const MAP_COLS = 24;
const MAP_ROWS = 18;
const TILE_SIZE = 80; // 80x80 px tiles. Total map size is 1920x1440
const PLAYER_RADIUS = 18;

// Weapon parameters
const WEAPONS = {
  pistol: { name: 'Pistol', damage: 20, maxAmmo: 7, reloadTime: 1200, cooldown: 400, color: '#f1c40f', bulletSpeed: 16 },
  smg: { name: 'SMG', damage: 20, maxAmmo: 30, reloadTime: 1800, cooldown: 120, color: '#3498db', bulletSpeed: 18 },
  shotgun: { name: 'Shotgun', damage: 22, maxAmmo: 5, reloadTime: 2200, cooldown: 800, color: '#e67e22', bulletSpeed: 14, range: 250 },
  knife: { name: 'Knife', damage: 100, maxAmmo: 1, reloadTime: 0, cooldown: 500, color: '#e74c3c' }
};

// Rooms storage
const rooms = {};

// Helper: Generate Random Room-and-Corridor Map
function generateMap() {
  const grid = Array(MAP_ROWS).fill(null).map(() => Array(MAP_COLS).fill(1)); // 1 is wall, 0 is empty
  const roomsList = [];

  // 1. Try to place random rooms
  const minRoomSize = 3;
  const maxRoomSize = 5;
  const roomCount = 6;

  for (let i = 0; i < roomCount; i++) {
    const w = Math.floor(Math.random() * (maxRoomSize - minRoomSize + 1)) + minRoomSize;
    const h = Math.floor(Math.random() * (maxRoomSize - minRoomSize + 1)) + minRoomSize;
    const x = Math.floor(Math.random() * (MAP_COLS - w - 2)) + 1;
    const y = Math.floor(Math.random() * (MAP_ROWS - h - 2)) + 1;

    // Check overlap
    let overlap = false;
    for (const r of roomsList) {
      if (x < r.x + r.w + 1 && x + w > r.x - 1 && y < r.y + r.h + 1 && y + h > r.y - 1) {
        overlap = true;
        break;
      }
    }

    if (!overlap) {
      const room = { x, y, w, h, cx: Math.floor(x + w / 2), cy: Math.floor(y + h / 2) };
      roomsList.push(room);

      // Carve room
      for (let ry = y; ry < y + h; ry++) {
        for (let rx = x; rx < x + w; rx++) {
          grid[ry][rx] = 0;
        }
      }
    }
  }

  // If we couldn't place at least 3 rooms, retry
  if (roomsList.length < 3) {
    return generateMap();
  }

  // 2. Connect rooms with hallways
  for (let i = 0; i < roomsList.length - 1; i++) {
    const r1 = roomsList[i];
    const r2 = roomsList[i + 1];

    // Horizontal connection
    const startX = Math.min(r1.cx, r2.cx);
    const endX = Math.max(r1.cx, r2.cx);
    for (let hx = startX; hx <= endX; hx++) {
      grid[r1.cy][hx] = 0;
    }

    // Vertical connection
    const startY = Math.min(r1.cy, r2.cy);
    const endY = Math.max(r1.cy, r2.cy);
    for (let hy = startY; hy <= endY; hy++) {
      grid[hy][r2.cx] = 0;
    }
  }

  return { grid, roomsList };
}

// Get random spawn position in empty tile
function getRandomSpawnPosition(grid) {
  const emptyTiles = [];
  for (let r = 1; r < MAP_ROWS - 1; r++) {
    for (let c = 1; c < MAP_COLS - 1; c++) {
      if (grid[r][c] === 0) {
        emptyTiles.push({ x: c * TILE_SIZE + TILE_SIZE / 2, y: r * TILE_SIZE + TILE_SIZE / 2 });
      }
    }
  }
  if (emptyTiles.length === 0) {
    return { x: TILE_SIZE * 1.5, y: TILE_SIZE * 1.5 };
  }
  const index = Math.floor(Math.random() * emptyTiles.length);
  return emptyTiles[index];
}

// Bot Wall Collision Check
function checkBotWallCollision(x, y, grid) {
  const radius = PLAYER_RADIUS;
  const left = Math.floor((x - radius) / TILE_SIZE);
  const right = Math.floor((x + radius) / TILE_SIZE);
  const top = Math.floor((y - radius) / TILE_SIZE);
  const bottom = Math.floor((y + radius) / TILE_SIZE);

  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      if (r >= 0 && r < MAP_ROWS && c >= 0 && c < MAP_COLS) {
        if (grid[r][c] === 1) return true;
      } else {
        return true;
      }
    }
  }
  return false;
}

// Spawn AI Bots
function spawnBots(room) {
  const botNames = ['Slayer', 'Phantom', 'Stalker', 'Reaper', 'Ghost'];
  const weaponsList = ['pistol', 'smg', 'shotgun', 'knife'];
  
  for (let i = 0; i < 3; i++) {
    const botId = `bot-${Math.random().toString(36).substring(2, 9)}`;
    const spawn = getRandomSpawnPosition(room.grid);
    const weapon = weaponsList[Math.floor(Math.random() * weaponsList.length)];
    
    room.players[botId] = {
      id: botId,
      nickname: `[BOT] ${botNames[i % botNames.length]}`,
      x: spawn.x,
      y: spawn.y,
      angle: Math.random() * Math.PI * 2,
      health: 100,
      isDead: false,
      activeWeapon: weapon,
      ammo: WEAPONS[weapon].maxAmmo,
      weaponReserve: weapon === 'pistol' ? Infinity : 90,
      reloading: false,
      color: '#7f8c8d', // Bot metallic grey color
      kills: 0,
      deaths: 0,
      isBot: true,
      botState: 'patrol',
      lastShot: 0,
      changeDirTimer: Math.floor(Math.random() * 60) + 30
    };
  }
}

// Generate random weapon drops on floor
function generateWeaponDrops(grid, roomsList) {
  const drops = [];
  const weaponTypes = ['smg', 'shotgun', 'knife'];
  // Spawn 1-2 weapons in each room
  roomsList.forEach(room => {
    const numWeapons = Math.floor(Math.random() * 2) + 1; // 1 or 2 weapons per room
    for (let i = 0; i < numWeapons; i++) {
      const rx = Math.floor(Math.random() * room.w) + room.x;
      const ry = Math.floor(Math.random() * room.h) + room.y;
      
      const type = weaponTypes[Math.floor(Math.random() * weaponTypes.length)];
      drops.push({
        id: `w-${Math.random().toString(36).substring(2, 9)}`,
        x: rx * TILE_SIZE + TILE_SIZE / 2 + (Math.random() - 0.5) * 20,
        y: ry * TILE_SIZE + TILE_SIZE / 2 + (Math.random() - 0.5) * 20,
        type,
        ammo: type === 'smg' ? 90 : type === 'shotgun' ? 15 : 1 // total reserves
      });
    }
  });
  return drops;
}

// Find or Create Room
function getOrCreateRoom(roomId) {
  const id = roomId || Math.random().toString(36).substring(2, 6).toUpperCase();
  if (!rooms[id]) {
    const mapData = generateMap();
    rooms[id] = {
      id,
      grid: mapData.grid,
      roomsList: mapData.roomsList,
      players: {},
      bullets: [],
      weapons: generateWeaponDrops(mapData.grid, mapData.roomsList),
      state: 'waiting', // waiting, active, finished
      winner: null,
      countdown: 0
    };
    spawnBots(rooms[id]);
  }
  return rooms[id];
}

// Check victory condition (First player or bot to reach 20 kills wins)
function checkVictory(room) {
  if (room.state !== 'active') return;

  const playersList = Object.values(room.players);
  const winner = playersList.find(p => p.kills >= 20);

  if (winner) {
    room.state = 'finished';
    room.winner = winner.nickname;
    room.countdown = 5; // 5 seconds reset countdown

    io.to(room.id).emit('roundFinished', {
      winner: winner.nickname,
      scores: Object.values(room.players).map(p => ({ nickname: p.nickname, kills: p.kills, deaths: p.deaths }))
    });

    // Start reset timer
    const interval = setInterval(() => {
      room.countdown--;
      if (room.countdown <= 0) {
        clearInterval(interval);
        resetRound(room);
      } else {
        io.to(room.id).emit('resetCountdown', room.countdown);
      }
    }, 1000);
  }
}

// Unified Player Death, Scoring, and Respawning system
function killPlayer(room, victimId, killerId) {
  const victim = room.players[victimId];
  if (!victim || victim.isDead) return;

  victim.isDead = true;
  victim.deaths++;

  const killer = room.players[killerId];
  if (killer) {
    killer.kills++;
  }

  io.to(room.id).emit('playerKilled', {
    victimId,
    victimName: victim.nickname,
    killerId,
    killerName: killer ? killer.nickname : 'System'
  });

  checkVictory(room);

  // Respawn after 4 seconds
  setTimeout(() => {
    if (room.players[victimId] && room.players[victimId].isDead && room.state === 'active') {
      const spawn = getRandomSpawnPosition(room.grid);
      const target = room.players[victimId];
      target.x = spawn.x;
      target.y = spawn.y;
      target.health = 100;
      target.isDead = false;
      target.activeWeapon = 'pistol';
      target.ammo = WEAPONS.pistol.maxAmmo;
      target.weaponReserve = Infinity;
      target.reloading = false;

      // Broadcast respawn coordinates
      io.to(room.id).emit('playerRespawned', {
        playerId: victimId,
        x: spawn.x,
        y: spawn.y
      });
    }
  }, 4000);
}

// Reset round with new map and fresh players
function resetRound(room) {
  const mapData = generateMap();
  room.grid = mapData.grid;
  room.roomsList = mapData.roomsList;
  room.weapons = generateWeaponDrops(mapData.grid, mapData.roomsList);
  room.state = 'active';
  room.winner = null;
  room.bullets = [];

  // Remove old bots
  Object.keys(room.players).forEach(id => {
    if (room.players[id].isBot) {
      delete room.players[id];
    }
  });

  // Reset human players
  Object.keys(room.players).forEach(id => {
    const p = room.players[id];
    const spawn = getRandomSpawnPosition(room.grid);
    p.x = spawn.x;
    p.y = spawn.y;
    p.health = 100;
    p.isDead = false;
    p.activeWeapon = 'pistol';
    p.ammo = WEAPONS.pistol.maxAmmo;
    p.weaponReserve = Infinity;
    p.reloading = false;
    p.kills = 0;
    p.deaths = 0;
  });

  // Spawn new bots
  spawnBots(room);

  io.to(room.id).emit('roundStarted', {
    grid: room.grid,
    weapons: room.weapons,
    players: room.players
  });
}

// Server game update tick (45 FPS)
setInterval(() => {
  Object.keys(rooms).forEach(roomId => {
    const room = rooms[roomId];
    if (room.state !== 'active') return;

    // Bullet physics update
    const activeBullets = [];
    room.bullets.forEach(b => {
      // Move bullet
      b.x += Math.cos(b.angle) * b.speed;
      b.y += Math.sin(b.angle) * b.speed;
      b.distanceTraveled += b.speed;

      // Check map boundaries & walls
      const tileX = Math.floor(b.x / TILE_SIZE);
      const tileY = Math.floor(b.y / TILE_SIZE);
      
      let hitWall = false;
      if (tileX < 0 || tileX >= MAP_COLS || tileY < 0 || tileY >= MAP_ROWS || room.grid[tileY][tileX] === 1) {
        hitWall = true;
      }

      // Check distance range (for shotgun)
      const rangeLimit = WEAPONS[b.weapon].range || 1000;
      if (b.distanceTraveled >= rangeLimit) {
        hitWall = true;
      }

      if (hitWall) {
        // Broadcast bullet explosion particle
        io.to(room.id).emit('bulletHitWall', { x: b.x, y: b.y });
        return;
      }

      // Check collision with other players
      let hitPlayer = null;
      Object.keys(room.players).forEach(pId => {
        if (pId === b.ownerId) return; // Cannot shoot yourself
        const p = room.players[pId];
        if (p.isDead) return;

        const dist = Math.hypot(p.x - b.x, p.y - b.y);
        if (dist < PLAYER_RADIUS + 4) { // bullet radius ~4
          hitPlayer = pId;
        }
      });

      if (hitPlayer) {
        const victim = room.players[hitPlayer];
        const weaponStats = WEAPONS[b.weapon];
        const damage = weaponStats.damage;
        
        victim.health -= damage;
        
        // Broadcast hit event (blood particles, screen shake for victim)
        io.to(room.id).emit('playerHit', { 
          victimId: hitPlayer, 
          damage, 
          health: victim.health,
          x: b.x, 
          y: b.y,
          dirX: Math.cos(b.angle),
          dirY: Math.sin(b.angle)
        });

        // Check if victim died
        if (victim.health <= 0) {
          killPlayer(room, hitPlayer, b.ownerId);
        }

        return; // Bullet destroyed
      }

      activeBullets.push(b);
    });

    room.bullets = activeBullets;

    // Update Bots AI behavior
    Object.keys(room.players).forEach(pId => {
      const player = room.players[pId];
      if (!player.isBot || player.isDead) return;

      player.changeDirTimer--;

      // AI direction change if timer expires
      if (player.changeDirTimer <= 0) {
        player.angle = Math.random() * Math.PI * 2;
        player.changeDirTimer = Math.floor(Math.random() * 80) + 40;
      }

      // Check closest target (human player)
      let closestPlayer = null;
      let minDist = 320; // Aggro vision range
      Object.keys(room.players).forEach(otherId => {
        const other = room.players[otherId];
        if (other.isDead || other.isBot) return;
        const dist = Math.hypot(other.x - player.x, other.y - player.y);
        if (dist < minDist) {
          minDist = dist;
          closestPlayer = other;
        }
      });

      if (closestPlayer) {
        // Face player
        player.angle = Math.atan2(closestPlayer.y - player.y, closestPlayer.x - player.x);

        // Try to attack based on weapon cooldowns
        const now = Date.now();
        const weaponStats = WEAPONS[player.activeWeapon];
        if (!player.lastShot) player.lastShot = 0;
        
        if (now - player.lastShot >= (weaponStats.cooldown || 500) * 1.5) {
          player.lastShot = now;

          if (player.activeWeapon === 'knife') {
            if (minDist < 60) {
              closestPlayer.health -= weaponStats.damage;
              io.to(room.id).emit('playerHit', {
                victimId: closestPlayer.id,
                damage: weaponStats.damage,
                health: closestPlayer.health,
                x: closestPlayer.x,
                y: closestPlayer.y,
                dirX: Math.cos(player.angle),
                dirY: Math.sin(player.angle)
              });

              if (closestPlayer.health <= 0) {
                killPlayer(room, closestPlayer.id, player.id);
              }
              io.to(room.id).emit('knifeSlash', {
                ownerId: player.id,
                x: player.x,
                y: player.y,
                angle: player.angle
              });
            }
          } else if (player.activeWeapon === 'shotgun') {
            const numPellets = 5;
            const spreadAngle = 0.25;
            const angleStep = spreadAngle / (numPellets - 1);
            const startAngle = player.angle - spreadAngle / 2;

            for (let i = 0; i < numPellets; i++) {
              const pelletAngle = startAngle + i * angleStep + (Math.random() - 0.5) * 0.05;
              room.bullets.push({
                id: `b-${Math.random().toString(36).substring(2, 9)}`,
                ownerId: player.id,
                x: player.x + Math.cos(player.angle) * (PLAYER_RADIUS + 5),
                y: player.y + Math.sin(player.angle) * (PLAYER_RADIUS + 5),
                angle: pelletAngle,
                speed: weaponStats.bulletSpeed + (Math.random() - 0.5) * 2,
                weapon: 'shotgun',
                distanceTraveled: 0
              });
            }
            io.to(room.id).emit('playerFired', { playerId: player.id, weapon: 'shotgun', ammo: 99 });
          } else {
            // Pistol or SMG
            room.bullets.push({
              id: `b-${Math.random().toString(36).substring(2, 9)}`,
              ownerId: player.id,
              x: player.x + Math.cos(player.angle) * (PLAYER_RADIUS + 5),
              y: player.y + Math.sin(player.angle) * (PLAYER_RADIUS + 5),
              angle: player.angle + (Math.random() - 0.5) * 0.08,
              speed: weaponStats.bulletSpeed,
              weapon: player.activeWeapon,
              distanceTraveled: 0
            });
            io.to(room.id).emit('playerFired', { playerId: player.id, weapon: player.activeWeapon, ammo: 99 });
          }
        }
      }

      // Move bot
      const botSpeed = closestPlayer ? 2.0 : 1.4;
      const dx = Math.cos(player.angle) * botSpeed;
      const dy = Math.sin(player.angle) * botSpeed;

      const testX = player.x + dx;
      const testY = player.y + dy;

      const colX = checkBotWallCollision(testX, player.y, room.grid);
      const colY = checkBotWallCollision(player.x, testY, room.grid);

      if (!colX) player.x = testX;
      if (!colY) player.y = testY;

      if (colX || colY) {
        player.angle = Math.random() * Math.PI * 2;
        player.changeDirTimer = Math.floor(Math.random() * 60) + 30;
      }
    });

    // Broadcast state updates to the room
    io.to(room.id).emit('gameState', {
      players: room.players,
      bullets: room.bullets
    });
  });
}, 22); // ~45 FPS update tick

// Socket connection handlers
io.on('connection', (socket) => {
  let currentRoom = null;
  let playerId = socket.id;

  console.log(`Socket connected: ${playerId}`);

  // Handshake to list rooms
  socket.on('getRoomsList', () => {
    const list = Object.keys(rooms).map(id => ({
      id,
      playerCount: Object.keys(rooms[id].players).length,
      state: rooms[id].state
    }));
    socket.emit('roomsList', list);
  });

  // Join or Create Room
  socket.on('joinRoom', ({ nickname, roomId }) => {
    const room = getOrCreateRoom(roomId);
    currentRoom = room;

    socket.join(room.id);

    // Initial player state
    const colors = ['#e74c3c', '#9b59b6', '#3498db', '#1abc9c', '#2ecc71', '#e67e22', '#e84393', '#00cec9'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];
    const spawn = getRandomSpawnPosition(room.grid);

    room.players[playerId] = {
      id: playerId,
      nickname: nickname || `Player ${Math.floor(Math.random() * 900) + 100}`,
      x: spawn.x,
      y: spawn.y,
      angle: 0,
      health: 100,
      isDead: false,
      activeWeapon: 'pistol',
      ammo: WEAPONS.pistol.maxAmmo,
      weaponReserve: Infinity,
      reloading: false,
      color: randomColor,
      kills: 0,
      deaths: 0
    };

    // If room was waiting and now we have players, activate it
    if (room.state === 'waiting') {
      room.state = 'active';
    }

    console.log(`Player ${room.players[playerId].nickname} (${playerId}) joined Room ${room.id}`);

    // Send map info and lobby state to the joining player
    socket.emit('initGame', {
      roomId: room.id,
      grid: room.grid,
      weapons: room.weapons,
      playerId: playerId,
      players: room.players
    });

    // Notify other players in the room
    socket.to(room.id).emit('playerJoined', room.players[playerId]);
  });

  // Handle Player Inputs (movement + orientation)
  socket.on('updateInput', (data) => {
    if (!currentRoom || currentRoom.state !== 'active') return;
    const player = currentRoom.players[playerId];
    if (!player || player.isDead) return;

    // Update position and direction (validated by client grid collisions)
    player.x = data.x;
    player.y = data.y;
    player.angle = data.angle;
  });

  // Handle fire request
  socket.on('shoot', (data) => {
    if (!currentRoom || currentRoom.state !== 'active') return;
    const player = currentRoom.players[playerId];
    if (!player || player.isDead || player.reloading) return;

    const weaponStats = WEAPONS[player.activeWeapon];

    if (player.ammo <= 0) {
      socket.emit('outOfAmmo');
      return;
    }

    player.ammo--;

    // Spawn bullets based on weapon type
    if (player.activeWeapon === 'shotgun') {
      // Shotgun spreads 5 pellets
      const numPellets = 5;
      const spreadAngle = 0.25; // total spread in radians
      const angleStep = spreadAngle / (numPellets - 1);
      const startAngle = player.angle - spreadAngle / 2;

      for (let i = 0; i < numPellets; i++) {
        const pelletAngle = startAngle + i * angleStep + (Math.random() - 0.5) * 0.05;
        currentRoom.bullets.push({
          id: `b-${Math.random().toString(36).substring(2, 9)}`,
          ownerId: playerId,
          x: player.x + Math.cos(player.angle) * (PLAYER_RADIUS + 5),
          y: player.y + Math.sin(player.angle) * (PLAYER_RADIUS + 5),
          angle: pelletAngle,
          speed: weaponStats.bulletSpeed + (Math.random() - 0.5) * 2,
          weapon: 'shotgun',
          distanceTraveled: 0
        });
      }
    } else if (player.activeWeapon === 'knife') {
      // Melee knife attack: immediate short range arc hit check
      const range = 65;
      const arc = 1.0; // Angle spread of swing

      // Check hit immediate forward
      let hitVictimId = null;
      Object.keys(currentRoom.players).forEach(pId => {
        if (pId === playerId) return;
        const target = currentRoom.players[pId];
        if (target.isDead) return;

        const dist = Math.hypot(target.x - player.x, target.y - player.y);
        if (dist <= range) {
          // Check if target is inside the front slash arc
          const angleToTarget = Math.atan2(target.y - player.y, target.x - player.x);
          let diff = angleToTarget - player.angle;
          // Normalize diff
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));

          if (Math.abs(diff) <= arc / 2) {
            hitVictimId = pId;
          }
        }
      });

      if (hitVictimId) {
        const victim = currentRoom.players[hitVictimId];
        victim.health -= weaponStats.damage;

        io.to(currentRoom.id).emit('playerHit', {
          victimId: hitVictimId,
          damage: weaponStats.damage,
          health: victim.health,
          x: victim.x,
          y: victim.y,
          dirX: Math.cos(player.angle),
          dirY: Math.sin(player.angle)
        });

        if (victim.health <= 0) {
          killPlayer(currentRoom, hitVictimId, playerId);
        }
      }

      // Broadcast melee swipe animation event to clients
      io.to(currentRoom.id).emit('knifeSlash', {
        ownerId: playerId,
        x: player.x,
        y: player.y,
        angle: player.angle
      });
      
      // Knife ammo remains 1 (infinite melee)
      player.ammo = 1;
    } else {
      // Normal bullet (Pistol or SMG)
      currentRoom.bullets.push({
        id: `b-${Math.random().toString(36).substring(2, 9)}`,
        ownerId: playerId,
        x: player.x + Math.cos(player.angle) * (PLAYER_RADIUS + 5),
        y: player.y + Math.sin(player.angle) * (PLAYER_RADIUS + 5),
        angle: player.angle + (player.activeWeapon === 'smg' ? (Math.random() - 0.5) * 0.12 : 0), // smg spray inaccuracy
        speed: weaponStats.bulletSpeed,
        weapon: player.activeWeapon,
        distanceTraveled: 0
      });
    }

    // Auto trigger switch back to pistol if empty reserves on floor items
    if (player.activeWeapon !== 'pistol' && player.activeWeapon !== 'knife' && player.ammo <= 0) {
      player.weaponReserve -= weaponStats.maxAmmo;
      if (player.weaponReserve <= 0) {
        // Discard SMG/Shotgun, switch back to Pistol
        setTimeout(() => {
          player.activeWeapon = 'pistol';
          player.ammo = WEAPONS.pistol.maxAmmo;
          player.weaponReserve = Infinity;
          socket.emit('weaponAutoSwitched', { weapon: 'pistol', ammo: player.ammo });
        }, 800);
      }
    }

    io.to(currentRoom.id).emit('playerFired', {
      playerId: playerId,
      weapon: player.activeWeapon,
      ammo: player.ammo
    });
  });

  // Handle reload request
  socket.on('reload', () => {
    if (!currentRoom || currentRoom.state !== 'active') return;
    const player = currentRoom.players[playerId];
    if (!player || player.isDead || player.reloading) return;

    const weaponStats = WEAPONS[player.activeWeapon];
    if (player.activeWeapon === 'knife') return; // Cannot reload knife

    if (player.ammo === weaponStats.maxAmmo) return; // Full magazine

    player.reloading = true;
    io.to(currentRoom.id).emit('playerReloading', { playerId: playerId, reloadTime: weaponStats.reloadTime });

    setTimeout(() => {
      // Re-verify player state after reload delay
      if (currentRoom && currentRoom.players[playerId]) {
        const p = currentRoom.players[playerId];
        p.reloading = false;
        p.ammo = weaponStats.maxAmmo;
        io.to(currentRoom.id).emit('playerReloaded', { playerId: playerId, ammo: p.ammo });
      }
    }, weaponStats.reloadTime);
  });

  // Handle Weapon Pickup
  socket.on('pickupWeapon', (data) => {
    if (!currentRoom || currentRoom.state !== 'active') return;
    const player = currentRoom.players[playerId];
    if (!player || player.isDead) return;

    const weaponIndex = currentRoom.weapons.findIndex(w => w.id === data.weaponId);
    if (weaponIndex !== -1) {
      const droppedWeapon = currentRoom.weapons[weaponIndex];
      
      // Update player weapon state
      player.activeWeapon = droppedWeapon.type;
      player.ammo = WEAPONS[droppedWeapon.type].maxAmmo;
      player.weaponReserve = droppedWeapon.ammo;
      player.reloading = false;

      // Remove from floor
      currentRoom.weapons.splice(weaponIndex, 1);

      // Broadcast pickup
      io.to(currentRoom.id).emit('weaponPickedUp', {
        playerId,
        weaponId: droppedWeapon.id,
        weaponType: droppedWeapon.type,
        weapons: currentRoom.weapons
      });
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${playerId}`);
    if (currentRoom) {
      delete currentRoom.players[playerId];
      socket.to(currentRoom.id).emit('playerLeft', playerId);

      // Check if room is empty
      const remainingCount = Object.keys(currentRoom.players).length;
      if (remainingCount === 0) {
        delete rooms[currentRoom.id];
        console.log(`Room ${currentRoom.id} deleted (empty)`);
      } else {
        // Check victory in case someone disconnected and left only 1 player alive
        checkVictory(currentRoom);
      }
    }
  });
});

// Run server
server.listen(PORT, () => {
  console.log(`Server listening on *:${PORT}`);
});
