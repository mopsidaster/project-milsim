const currentHost = window.location.hostname;

const API = {
    BASE_URL: `http://${currentHost}:3000/api`,
    WS_URL: `ws://${currentHost}:3000`,
    token: localStorage.getItem('milsim_token') || null,
    user: JSON.parse(localStorage.getItem('milsim_user')) || null,
    socket: null,
    chatCallback: null,

    async request(endpoint, method = 'GET', body = null, isFormData = false) {
        const headers = {};
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        if (!isFormData) headers['Content-Type'] = 'application/json';

        const options = { method, headers };
        if (body) options.body = isFormData ? body : JSON.stringify(body);

        const res = await fetch(`${this.BASE_URL}${endpoint}`, options);
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || 'Ошибка запроса к серверу');
        }
        return res.json();
    },

    saveAuth(token, user) {
        this.token = token;
        this.user = user;
        localStorage.setItem('milsim_token', token);
        localStorage.setItem('milsim_user', JSON.stringify(user));
    },

    logout() {
        this.token = null;
        this.user = null;
        localStorage.removeItem('milsim_token');
        localStorage.removeItem('milsim_user');
        if (this.socket) this.socket.close();
    },

    async register(nickname, password) {
        const data = await this.request('/register', 'POST', { nickname, password });
        this.saveAuth(data.token, data.user);
    },

    async login(nickname, password) {
        const data = await this.request('/login', 'POST', { nickname, password });
        this.saveAuth(data.token, data.user);
    },

    async updateProfile(bio, favoriteFaction, avatarFile) {
        const formData = new FormData();
        formData.append('bio', bio);
        formData.append('favoriteFaction', favoriteFaction);
        if (avatarFile) formData.append('avatar', avatarFile);

        const user = await this.request('/profile', 'PUT', formData, true);
        this.user = user;
        localStorage.setItem('milsim_user', JSON.stringify(user));
        return user;
    },

    async searchUsers(query) {
        return await this.request(`/users/search?q=${encodeURIComponent(query)}`);
    },

    async addFriend(friendId) {
        return await this.request('/friends/add', 'POST', { friendId });
    },

    async getFriends() {
        return await this.request('/friends');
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

    connectChat(onMessage) {
        if (this.socket) return;
        this.chatCallback = onMessage;
        this.socket = new WebSocket(this.WS_URL);

        this.socket.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (this.chatCallback) this.chatCallback(data);
        };

        this.socket.onclose = () => {
            console.log('Чат отключен');
            this.socket = null;
        };
    },

    sendChatMessage(message) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({
                type: 'chat',
                userId: this.user.id,
                nickname: this.user.nickname,
                message: message
            }));
        }
    }
};