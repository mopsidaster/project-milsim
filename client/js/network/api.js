const currentHost = window.location.hostname;

const API = {
    BASE_URL: `http://${currentHost}:3000/api`,
    WS_URL: `ws://${currentHost}:3000`,
    token: localStorage.getItem('milsim_token') || null,
    user: JSON.parse(localStorage.getItem('milsim_user')) || null,
    socket: null,
    chatCallback: null,
    reconnectTimer: null,

    async request(endpoint, method = 'GET', body = null, isFormData = false) {
        const headers = {};
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        // Не устанавливаем Content-Type для FormData, браузер сделает это сам с boundary
        if (!isFormData) headers['Content-Type'] = 'application/json';

        const options = { method, headers };
        if (body) options.body = isFormData ? body : JSON.stringify(body);

        try {
            const res = await fetch(`${this.BASE_URL}${endpoint}`, options);
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || 'Ошибка запроса к серверу');
            }
            return res.json();
        } catch (e) {
            console.error(`API Error [${endpoint}]:`, e);
            throw e;
        }
    },

    saveAuth(token, user) {
        this.token = token;
        this.user = user;
        localStorage.setItem('milsim_token', token);
        localStorage.setItem('milsim_user', JSON.stringify(user));
        this._sendSocketAuth();
    },

    logout() {
        this.token = null;
        this.user = null;
        localStorage.removeItem('milsim_token');
        localStorage.removeItem('milsim_user');
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        if (this.socket) {
            this.socket.close();
            this.socket = null;
        }
    },

    async register(nickname, password) {
        const data = await this.request('/register', 'POST', { nickname, password });
        this.saveAuth(data.token, data.user);
    },

    async login(nickname, password) {
        const data = await this.request('/login', 'POST', { nickname, password });
        this.saveAuth(data.token, data.user);
    },

    // ИСПРАВЛЕНО: Использование FormData и возврат обновленного юзера
    async updateProfile(bio, favoriteFaction, avatarFile) {
        const formData = new FormData();
        formData.append('bio', bio);
        formData.append('favoriteFaction', favoriteFaction);
        if (avatarFile) formData.append('avatar', avatarFile);

        const user = await this.request('/profile', 'PUT', formData, true);

        // Обновляем локальные данные
        this.user = user;
        localStorage.setItem('milsim_user', JSON.stringify(user));
        return user;
    },

    async searchUsers(query) {
        return await this.request(`/users/search?q=${encodeURIComponent(query)}`);
    },

    async getUser(userId) {
        return await this.request(`/users/${userId}`);
    },

    async addFriend(friendId) {
        return await this.request('/friends/add', 'POST', { friendId });
    },

    async getFriends() {
        return await this.request('/friends');
    },

    async acceptFriend(friendId) {
        return await this.request('/friends/accept', 'POST', { friendId });
    },

    async rejectFriend(friendId) {
        return await this.request('/friends/reject', 'POST', { friendId });
    },

    async getConversations() {
        return await this.request('/messages/conversations');
    },

    async getMessages(userId) {
        return await this.request(`/messages/${userId}`);
    },

    async sendDirectMessage(userId, message) {
        return await this.request(`/messages/${userId}`, 'POST', { message });
    },

    async markMessagesRead(userId) {
        return await this.request(`/messages/${userId}/read`, 'POST');
    },

    async uploadMap(name, description, mapData) {
        return await this.request('/maps/upload', 'POST', { name, description, data: mapData });
    },

    async getCommunityMaps() {
        return await this.request('/maps');
    },

    async getMapDetails(mapId) {
        return await this.request(`/maps/${mapId}`);
    },

    async reviewMap(mapId, rating, comment) {
        return await this.request(`/maps/${mapId}/review`, 'POST', { rating, comment });
    },

    async getMapReviews(mapId) {
        return await this.request(`/maps/${mapId}/reviews`);
    },

    // ИСПРАВЛЕНО: Надежное подключение с автопереподключением
    connectChat(onMessage) {
        this.chatCallback = onMessage;
        this._connectSocket();
    },

    _connectSocket() {
        // Если уже подключено или в процессе - не лезем
        if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
            return;
        }

        console.log(`[API] Подключение к чату: ${this.WS_URL}`);

        try {
            this.socket = new WebSocket(this.WS_URL);
        } catch (e) {
            console.error('[API] Ошибка создания WebSocket', e);
            this._scheduleReconnect();
            return;
        }

        this.socket.onopen = () => {
            console.log('[API] Чат подключен');
            if (this.reconnectTimer) {
                clearTimeout(this.reconnectTimer);
                this.reconnectTimer = null;
            }
            this._sendSocketAuth();
        };

        this.socket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (this.chatCallback) this.chatCallback(data);
            } catch (e) {
                console.error('[API] Ошибка парсинга сообщения чата', e);
            }
        };

        this.socket.onclose = () => {
            console.warn('[API] Чат отключен');
            this.socket = null;
            this._scheduleReconnect();
        };

        this.socket.onerror = (err) => {
            console.error('[API] Ошибка WebSocket', err);
            // onclose сработает следом автоматически
        };
    },

    _scheduleReconnect() {
        if (this.reconnectTimer) return;
        console.log('[API] Попытка переподключения через 3 сек...');
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this._connectSocket();
        }, 3000);
    },

    _sendSocketAuth() {
        if (this.socket && this.socket.readyState === WebSocket.OPEN && this.token) {
            this.socket.send(JSON.stringify({ type: 'auth', token: this.token }));
        }
    },

    // ИСПРАВЛЕНО: Передача аватара
    sendChatMessage(message) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({
                type: 'chat',
                userId: this.user.id,
                nickname: this.user.nickname,
                avatar: this.user.avatar, // <--- Передаем аватар
                message: message
            }));
        } else {
            console.warn('[API] Сокет не готов, сообщение не отправлено');
        }
    }
};
