const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Fix YouTube Error 153 by sending the required Referrer-Policy header
app.use((req, res, next) => {
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

// In-memory room state
const rooms = {};

function getRoom(roomId) {
  if (!rooms[roomId]) {
    rooms[roomId] = {
      users: {},
      video: { type: null, src: '', title: '' },
      watchlist: [
        { id: 1, title: 'La La Land', rating: 5, note: 'Jazz & starry nights' },
        { id: 2, title: 'Your Name (Kimi no Na wa)', rating: 5, note: 'Must rewatch together' }
      ]
    };
  }
  return rooms[roomId];
}

io.on('connection', (socket) => {
  let currentRoom = null;
  let currentName = 'Guest';

  socket.on('join-room', ({ roomId, name }) => {
    const cleanRoom = (roomId || 'LOVE-2026').trim().toUpperCase();
    currentRoom = cleanRoom;
    currentName = (name || 'Sweetheart').trim();

    socket.join(cleanRoom);
    const room = getRoom(cleanRoom);
    room.users[socket.id] = currentName;

    // Send current room state to the newly joined user
    socket.emit('room-state', {
      roomId: cleanRoom,
      users: Object.values(room.users),
      video: room.video,
      watchlist: room.watchlist
    });

    // Notify everyone in the room
    io.to(cleanRoom).emit('users-update', Object.values(room.users));
    socket.to(cleanRoom).emit('chat-message', {
      system: true,
      text: `${currentName} entered the theater.`
    });
  });

  // Sync video source (YouTube or MP4 URL)
  socket.on('load-video', (videoData) => {
    if (!currentRoom) return;
    const room = getRoom(currentRoom);
    room.video = videoData;
    socket.to(currentRoom).emit('load-video', videoData);
  });

  // Sync play, pause, and seek for HTML5 video
  socket.on('video-control', (data) => {
    if (!currentRoom) return;
    socket.to(currentRoom).emit('video-control', data);
  });

  // Sync live floating emoji reactions
  socket.on('reaction', (emoji) => {
    if (!currentRoom) return;
    io.to(currentRoom).emit('reaction', { emoji, from: currentName });
  });

  // Sync soundboard effects
  socket.on('sound-effect', (soundId) => {
    if (!currentRoom) return;
    io.to(currentRoom).emit('sound-effect', { soundId, from: currentName });
  });

  // Live chat
  socket.on('chat-message', (text) => {
    if (!currentRoom || !text.trim()) return;
    io.to(currentRoom).emit('chat-message', {
      system: false,
      sender: currentName,
      text: text.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  // Shared watchlist updates
  socket.on('update-watchlist', (watchlist) => {
    if (!currentRoom) return;
    const room = getRoom(currentRoom);
    room.watchlist = watchlist;
    socket.to(currentRoom).emit('watchlist-updated', watchlist);
  });

  socket.on('disconnect', () => {
    if (!currentRoom || !rooms[currentRoom]) return;
    delete rooms[currentRoom].users[socket.id];
    const remaining = Object.values(rooms[currentRoom].users);
    io.to(currentRoom).emit('users-update', remaining);
    socket.to(currentRoom).emit('chat-message', {
      system: true,
      text: `${currentName} left the theater.`
    });
    if (remaining.length === 0) delete rooms[currentRoom];
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n✨ CineTwo Private Theater is running at: http://localhost:${PORT}\n`);
});