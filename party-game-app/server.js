const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*"
  }
});

// 設定靜態檔案路徑
app.use(express.static(path.join(__dirname, 'public')));

// 房間資料儲存結構
// rooms = { "ABCD": { host: "socketId", players: [{ id, name, isHost }] } }
const rooms = {};

// 生成 4 位不重複英數字房號（過濾易混淆字元）
function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return rooms[code] ? generateRoomCode() : code;
}

io.on('connection', (socket) => {
  // 1. 房長建立房間
  socket.on('create_room', ({ playerName }) => {
    const roomId = generateRoomCode();
    rooms[roomId] = {
      host: socket.id,
      players: [{ id: socket.id, name: playerName, isHost: true }]
    };

    socket.join(roomId);
    socket.roomId = roomId;

    socket.emit('room_created', { roomId, players: rooms[roomId].players });
  });

  // 2. 玩家輸入房號加入
  socket.on('join_room', ({ roomId, playerName }) => {
    const cleanRoomId = roomId.trim().toUpperCase();
    const room = rooms[cleanRoomId];

    if (!room) {
      return socket.emit('error_message', '找不到此房間，請確認房號。');
    }

    if (room.players.length >= 20) {
      return socket.emit('error_message', '房間人數已滿（上限 20 人）。');
    }

    room.players.push({ id: socket.id, name: playerName, isHost: false });
    socket.join(cleanRoomId);
    socket.roomId = cleanRoomId;

    // 通知自己進入房間
    socket.emit('room_joined', { roomId: cleanRoomId, players: room.players });
    // 廣播給房間內其他人更新名單
    socket.to(cleanRoomId).emit('update_players', room.players);
  });

  // 3. 處理斷線
  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    if (roomId && rooms[roomId]) {
      rooms[roomId].players = rooms[roomId].players.filter(p => p.id !== socket.id);

      if (rooms[roomId].players.length === 0) {
        delete rooms[roomId]; // 房內無人時釋放記憶體
      } else {
        // 若房長斷線，自動移交權限給房內下一位玩家
        if (rooms[roomId].host === socket.id) {
          rooms[roomId].host = rooms[roomId].players[0].id;
          rooms[roomId].players[0].isHost = true;
        }
        io.to(roomId).emit('update_players', rooms[roomId].players);
      }
    }
  });
});

// 務必使用 process.env.PORT 以便 Zeabur 動態分配埠號
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});