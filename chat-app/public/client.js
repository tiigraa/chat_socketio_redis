class ChatApp {
    constructor() {
        this.socket = null;
        this.currentUser = null;
        this.currentChat = null;
        this.chatType = null; // 'private' or 'room'
        this.users = new Map();
        this.rooms = new Map();
        
        this.initializeEventListeners();
        this.showLoginModal();
    }

    initializeEventListeners() {
        // Логин
        document.getElementById('login-btn').addEventListener('click', () => this.login());
        document.getElementById('username-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.login();
        });

        // Навигация по чатам
        document.getElementById('private-chat-btn').addEventListener('click', () => this.showPrivateChats());
        document.getElementById('room-chat-btn').addEventListener('click', () => this.showRoomChats());

        // Создание комнаты
        document.getElementById('create-room-btn').addEventListener('click', () => this.createRoom());
        document.getElementById('new-room-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.createRoom();
        });

        // Отправка сообщений
        document.getElementById('send-message-btn').addEventListener('click', () => this.sendMessage());
        document.getElementById('message-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });
    }

    login() {
        const username = document.getElementById('username-input').value.trim();
        if (!username) {
            alert('Пожалуйста, введите имя');
            return;
        }

        this.currentUser = username;
        this.connectToServer();
        this.hideLoginModal();
    }

    connectToServer() {
        this.socket = io({
            auth: {
                username: this.currentUser
            }
        });

        this.setupSocketListeners();
    }

    setupSocketListeners() {
        this.socket.on('connect', () => {
            console.log('Connected to server');
            document.getElementById('username-display').textContent = this.currentUser;
        });

        this.socket.on('online_users', (users) => {
            this.updateUsersList(users);
        });

        this.socket.on('rooms_list', (rooms) => {
            this.updateRoomsList(rooms);
        });

        this.socket.on('new_message', (message) => {
            this.displayMessage(message);
        });

        this.socket.on('private_chat_history', (data) => {
            this.displayChatHistory(data.messages);
        });

        this.socket.on('room_history', (messages) => {
            this.displayChatHistory(messages);
        });

        this.socket.on('user_joined', (data) => {
            this.addSystemMessage(`${data.username} присоединился к чату`);
        });

        this.socket.on('user_left', (data) => {
            this.addSystemMessage(`${data.username} покинул чат`);
        });

        this.socket.on('error', (error) => {
            alert(`Ошибка: ${error.message}`);
        });

        // Запрашиваем данные при подключении
        this.socket.emit('get_users');
        this.socket.emit('get_rooms');
    }

    updateUsersList(users) {
        const usersList = document.getElementById('users-list');
        usersList.innerHTML = '';

        users.forEach(user => {
            if (user.username !== this.currentUser) {
                const userElement = document.createElement('div');
                userElement.className = 'user-item';
                userElement.innerHTML = `
                    <span class="online-status"></span>
                    ${user.username}
                `;
                userElement.addEventListener('click', () => this.selectPrivateChat(user));
                usersList.appendChild(userElement);
            }
        });
    }

    updateRoomsList(rooms) {
        const roomsList = document.getElementById('rooms-list');
        roomsList.innerHTML = '';

        // Добавляем общий чат
        const generalRoom = document.createElement('div');
        generalRoom.className = 'room-item';
        generalRoom.textContent = 'General Chat';
        generalRoom.addEventListener('click', () => this.selectRoomChat('general'));
        roomsList.appendChild(generalRoom);

        rooms.forEach(room => {
            const roomElement = document.createElement('div');
            roomElement.className = 'room-item';
            roomElement.textContent = room.name;
            roomElement.addEventListener('click', () => this.selectRoomChat(room.name));
            roomsList.appendChild(roomElement);
        });
    }

    selectPrivateChat(user) {
        this.currentChat = user.id;
        this.chatType = 'private';
        this.updateChatHeader(user.username, 'private');
        this.showMessageInput();
        
        // Запрашиваем историю чата
        this.socket.emit('get_private_chat', user.id);
        
        // Обновляем активный элемент
        this.updateActiveChatElement('.user-item', user.id);
    }

    selectRoomChat(roomName) {
        this.currentChat = roomName;
        this.chatType = 'room';
        this.updateChatHeader(roomName, 'room');
        this.showMessageInput();
        
        // Присоединяемся к комнате
        this.socket.emit('join_room', roomName);
        
        // Обновляем активный элемент
        this.updateActiveChatElement('.room-item', roomName);
    }

    updateChatHeader(name, type) {
        document.getElementById('current-chat-name').textContent = name;
        const typeText = type === 'private' ? 'Приватный чат' : 'Комната';
        document.getElementById('chat-info').textContent = typeText;
    }

    showMessageInput() {
        document.getElementById('message-input-container').classList.remove('hidden');
        document.getElementById('message-input').focus();
    }

    sendMessage() {
        const messageInput = document.getElementById('message-input');
        const message = messageInput.value.trim();
        
        if (!message || !this.currentChat || !this.chatType) return;

        this.socket.emit('send_message', {
            to: this.currentChat,
            message: message,
            type: this.chatType
        });

        messageInput.value = '';
    }

    displayMessage(message) {
        const messagesList = document.getElementById('messages-list');
        const messageElement = document.createElement('div');
        
        const isOwnMessage = message.from === this.socket.userId;
        messageElement.className = `message ${isOwnMessage ? 'own' : 'other'}`;
        
        const timestamp = new Date(message.timestamp).toLocaleTimeString();
        messageElement.innerHTML = `
            <div class="message-header">
                ${isOwnMessage ? 'Вы' : message.username} • ${timestamp}
            </div>
            <div class="message-content">${this.escapeHtml(message.message)}</div>
        `;
        
        messagesList.appendChild(messageElement);
        messagesList.scrollTop = messagesList.scrollHeight;
    }

    displayChatHistory(messages) {
        const messagesList = document.getElementById('messages-list');
        messagesList.innerHTML = '';
        
        messages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
               .forEach(message => this.displayMessage(message));
    }

    addSystemMessage(text) {
        const messagesList = document.getElementById('messages-list');
        const messageElement = document.createElement('div');
        messageElement.className = 'message system';
        messageElement.innerHTML = <em>${text}</em>;
        messagesList.appendChild(messageElement);
        messagesList.scrollTop = messagesList.scrollHeight;
    }

    createRoom() {
        const roomInput = document.getElementById('new-room-input');
        const roomName = roomInput.value.trim();
        
        if (!roomName) {
            alert('Пожалуйста, введите название комнаты');
            return;
        }

        this.socket.emit('create_room', roomName);
        roomInput.value = '';
    }

    showPrivateChats() {
        document.getElementById('private-chats').classList.remove('hidden');
        document.getElementById('room-chats').classList.add('hidden');
        document.getElementById('private-chat-btn').classList.add('active');
        document.getElementById('room-chat-btn').classList.remove('active');
    }

    showRoomChats() {
        document.getElementById('private-chats').classList.add('hidden');
        document.getElementById('room-chats').classList.remove('hidden');
        document.getElementById('private-chat-btn').classList.remove('active');
        document.getElementById('room-chat-btn').classList.add('active');
    }

    updateActiveChatElement(selector, identifier) {
        // Убираем активный класс у всех элементов
        document.querySelectorAll(selector).forEach(el => el.classList.remove('active'));
        
        // Добавляем активный класс к выбранному элементу
        const elements = document.querySelectorAll(selector);
        const targetElement = Array.from(elements).find(el => 
            el.textContent.includes(identifier) || el === identifier
        );
        if (targetElement) {
            targetElement.classList.add('active');
        }
    }

    showLoginModal() {
        document.getElementById('login-modal').classList.remove('hidden');
    }

    hideLoginModal() {
        document.getElementById('login-modal').classList.add('hidden');
    }

    escapeHtml(unsafe) {
        return unsafe
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }
}

// Инициализация приложения
document.addEventListener('DOMContentLoaded', () => {
    new ChatApp();
});