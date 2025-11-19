const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { v4: uuidv4 } = require("uuid");
const redisClient = require("./redis-client");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Раздача статических файлов
const path = require("path");
app.use(express.static(path.join(__dirname, "public")));

// Хранилище в памяти (дополнительно к Redis)
const users = new Map();
const rooms = new Map();

// Middleware для аутентификации
io.use(async (socket, next) => {
    const username = socket.handshake.auth.username;
    if (!username) {
        return next(new Error("Invalid username"));
    }
    socket.username = username;
    socket.userId = uuidv4();
    next();
});

io.on("connection", async (socket) => {
    console.log(`User ${socket.username} connected`);

    // Сохраняем пользователя
    users.set(socket.userId, {
        id: socket.userId,
        username: socket.username,
        socketId: socket.id,
        joinedAt: new Date()
    });

    await redisClient.sadd('online_users', socket.userId);
    await redisClient.hSet('users', socket.userId, users.get(socket.userId));

    // Отправляем список онлайн пользователей
    await updateOnlineUsers();

    // Присоединяем к общему чату
    socket.join("general");
    rooms.set("general", { name: "General Chat", users: new Set() });
    rooms.get("general").users.add(socket.userId);

    // События чата
    socket.on("send_message", async (data) => {
        try {
            const message = {
                id: uuidv4(),
                from: socket.userId,
                username: socket.username,
                to: data.to, // userId или room name
                message: data.message,
                timestamp: new Date(),
                type: data.type // 'private' или 'room'
            };

            // Сохраняем сообщение в Redis
            if (data.type === 'private') {
                const chatId = [socket.userId, data.to].sort().join('_');
                await redisClient.hSet(`chat_${chatId}`, message.id, message);
                
                // Отправляем приватное сообщение
                const recipient = Array.from(users.values()).find(u => u.id === data.to);
                if (recipient) {
                    io.to(recipient.socketId).emit("new_message", message);
                }
                socket.emit("new_message", message);
                
            } else if (data.type === 'room') {
                await redisClient.hSet(`room_${data.to}`, message.id, message);
                
                // Отправляем в комнату
                io.to(data.to).emit("new_message", message);
            }

            console.log(`Message from ${socket.username} to ${data.to}: ${data.message}`);
        } catch (error) {
            console.error("Error sending message:", error);
            socket.emit("error", { message: "Failed to send message" });
        }
    });

    // Создание комнаты
    socket.on("create_room", async (roomName) => {
        try {
            if (!rooms.has(roomName)) {
                rooms.set(roomName, { 
                    name: roomName, 
                    users: new Set(),
                    createdBy: socket.userId
                });
                
                await redisClient.hSet('rooms', roomName, {
                    name: roomName,
                    createdBy: socket.userId,
                    createdAt: new Date()
                });
                
                socket.emit("room_created", { name: roomName });
                await updateRoomList();
            }
        } catch (error) {
            socket.emit("error", { message: "Failed to create room" });
        }
    });

    // Присоединение к комнате
    socket.on("join_room", async (roomName) => {
        try {
            if (rooms.has(roomName)) {
                socket.join(roomName);
                rooms.get(roomName).users.add(socket.userId);
                
                // Получаем историю комнаты
                const roomHistory = await redisClient.hGetAll(`room_${roomName}`);
                socket.emit("room_history", Object.values(roomHistory));
                
                socket.emit("room_joined", { name: roomName });
                socket.to(roomName).emit("user_joined", { 
                    username: socket.username, 
                    room: roomName 
                });
            }
        } catch (error) {
            socket.emit("error", { message: "Failed to join room" });
        }
    });

    // Получение истории приватного чата
    socket.on("get_private_chat", async (otherUserId) => {
        try {
            const chatId = [socket.userId, otherUserId].sort().join('_');
            const chatHistory = await redisClient.hGetAll(`chat_${chatId}`);
            socket.emit("private_chat_history", {
                userId: otherUserId,
                messages: Object.values(chatHistory).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
            });
        } catch (error) {
            console.error("Error getting private chat:", error);
        }
    });

    // Получение списка пользователей
    socket.on("get_users", async () => {
        const usersList = Array.from(users.values()).map(u => ({
            id: u.id,
            username: u.username,
            online: true
        }));
        socket.emit("users_list", usersList);
    });

    // Получение списка комнат
    socket.on("get_rooms", async () => {
        await updateRoomList();
    });

    // Отключение пользователя
    socket.on("disconnect", async () => {
        console.log(`User ${socket.username} disconnected`);
        
        users.delete(socket.userId);
        await redisClient.srem('online_users', socket.userId);
        
        // Удаляем из всех комнат
        for (const [roomName, room] of rooms.entries()) {
            if (room.users.has(socket.userId)) {
                room.users.delete(socket.userId);
                socket.to(roomName).emit("user_left", { 
                    username: socket.username, 
                    room: roomName 
                });
            }
        }
        
        await updateOnlineUsers();
    });
});

// Вспомогательные функции
async function updateOnlineUsers() {
    const onlineUsers = await redisClient.smembers('online_users');
    const usersList = [];
    
    for (const userId of onlineUsers) {
        const user = await redisClient.hGet('users', userId);
        if (user) {
            usersList.push({
                id: user.id,
                username: user.username,
                online: true
            });
        }
    }
    
    io.emit("online_users", usersList);
}

async function updateRoomList() {
    const roomsData = await redisClient.hGetAll('rooms');
    io.emit("rooms_list", Object.values(roomsData));
}

// Запуск сервера
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Chat server running on port ${PORT}`);
});