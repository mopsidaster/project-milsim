// Личные сообщения.

Object.assign(UI, {

    /* ---------- Личные сообщения ---------- */
    async searchDmUsers() {
        const input = document.getElementById('dm-user-search');
        const results = document.getElementById('dm-search-results');
        if (!input || !results) return;
        const q = input.value.trim();
        if (!q) { results.innerHTML = ''; return; }
        if (!API.user) return this.showAuthScreen();
        results.innerHTML = '<div style="color:#888; padding:8px;">Поиск...</div>';
        try {
            const users = await API.searchUsers(q);
            const filtered = users.filter(u => u.id !== API.user.id);
            results.innerHTML = '';
            if (!filtered.length) {
                results.innerHTML = '<div style="color:#666; padding:8px;">Игроки не найдены</div>';
                return;
            }
            filtered.forEach(u => {
                const avatarUrl = (u.avatar && u.avatar !== 'default.png')
                    ? `http://${window.location.hostname}:3000/uploads/${u.avatar}`
                    : 'assets/def-av.png';
                const el = document.createElement('div');
                el.className = 'friend-item';
                el.innerHTML = `
                    <img src="${avatarUrl}" class="friend-avatar">
                    <span style="flex-grow:1">${this.escapeHtml(u.nickname)}</span>
                    <button class="menu-btn secondary" style="padding: 4px 8px; font-size:12px; width:auto;">Написать</button>
                `;
                el.querySelector('button').onclick = () => this.openDirectMessage(u.id);
                results.appendChild(el);
            });
        } catch (e) {
            results.innerHTML = `<div style="color:#f44">Ошибка: ${this.escapeHtml(e.message)}</div>`;
        }
    },

    async loadConversations() {
        const list = document.getElementById('dm-conversations');
        if (!list || !API.user) return;
        try {
            const conversations = await API.getConversations();
            if (!conversations.length) {
                list.innerHTML = '<div style="color:#666; padding:10px;">Диалогов пока нет</div>';
                return;
            }
            list.innerHTML = '';
            conversations.forEach(c => {
                const el = document.createElement('div');
                el.className = 'friend-item';
                if (this.currentDmUserId === c.id) el.style.borderColor = '#9f9';
                const avatarUrl = (c.avatar && c.avatar !== 'default.png')
                    ? `http://${window.location.hostname}:3000/uploads/${c.avatar}`
                    : 'assets/def-av.png';
                const unread = c.unread > 0
                    ? `<span style="min-width:18px; text-align:center; padding:1px 6px; border-radius:10px; background:#9f9; color:#111; font-size:11px; font-weight:bold;">${c.unread}</span>`
                    : '';
                el.innerHTML = `
                    <img src="${avatarUrl}" class="friend-avatar">
                    <div style="flex-grow:1; min-width:0;">
                        <div style="color:#9f9; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${this.escapeHtml(c.nickname)}</div>
                        <div style="color:#888; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${this.escapeHtml(c.last_message || '')}</div>
                    </div>
                    ${unread}
                `;
                el.onclick = () => this.openDirectMessage(c.id);
                list.appendChild(el);
            });
        } catch (e) {
            list.innerHTML = `<div style="color:#f44">Ошибка: ${this.escapeHtml(e.message)}</div>`;
        }
    },

    async openDirectMessage(userId) {
        if (!API.user) return this.showAuthScreen();
        try {
            const user = await API.getUser(userId);
            this.currentDmUserId = user.id;
            this.currentDmUser = user;
            this.showScreen('community');
            this.switchCommunityTab('messages');
            const header = document.getElementById('dm-chat-header');
            if (header) header.textContent = `Диалог с ${user.nickname}`;
            const input = document.getElementById('dm-input');
            const sendBtn = document.getElementById('dm-send-btn');
            if (input) input.disabled = false;
            if (sendBtn) sendBtn.disabled = false;
            const results = document.getElementById('dm-search-results');
            if (results) results.innerHTML = '';
            await this.loadDirectMessages(user.id);
            await this.loadConversations();
        } catch (e) {
            this.showAlert('Ошибка открытия диалога', e.message);
        }
    },

    async loadDirectMessages(userId) {
        const messages = await API.getMessages(userId);
        this.renderDirectMessages(messages);
        try {
            await API.markMessagesRead(userId);
        } catch (e) {
            console.error('Не удалось отметить сообщения прочитанными:', e);
        }
    },

    renderDirectMessages(messages) {
        const box = document.getElementById('dm-messages');
        if (!box) return;
        box.innerHTML = '';
        if (!messages || messages.length === 0) {
            box.innerHTML = '<div style="color:#666; padding:20px; text-align:center;">Сообщений пока нет</div>';
            return;
        }
        messages.forEach(m => this.appendDirectMessage(m, false));
        box.scrollTop = box.scrollHeight;
    },

    appendDirectMessage(message, scroll = true) {
        const box = document.getElementById('dm-messages');
        if (!box || !API.user) return;
        const isOwn = message.sender_id === API.user.id;
        const el = document.createElement('div');
        el.className = 'dm-msg' + (isOwn ? ' own' : '');
        const text = document.createElement('span');
        text.textContent = message.message;
        const time = document.createElement('span');
        time.className = 'dm-msg-time';
        if (message.created_at) {
            const date = new Date(message.created_at);
            if (!isNaN(date.getTime())) time.textContent = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        el.append(text, time);
        box.appendChild(el);
        if (scroll) box.scrollTop = box.scrollHeight;
    },

    async sendDirectMessage() {
        if (!API.user || !this.currentDmUserId) return;
        const input = document.getElementById('dm-input');
        if (!input) return;
        const text = input.value.trim();
        if (!text) return;
        const sendBtn = document.getElementById('dm-send-btn');
        if (sendBtn) sendBtn.disabled = true;
        try {
            const res = await API.sendDirectMessage(this.currentDmUserId, text);
            input.value = '';
            if (res && res.dm) this.appendDirectMessage(res.dm);
            this.loadConversations();
        } catch (e) {
            this.showAlert('Ошибка отправки сообщения', e.message);
        } finally {
            if (sendBtn) sendBtn.disabled = false;
            input.focus();
        }
    },

    handleIncomingDirectMessage(message) {
        if (!message || !API.user) return;
        const peerId = this.currentDmUserId;
        const belongsToOpenChat = peerId && (
            (message.sender_id === peerId && message.receiver_id === API.user.id) ||
            (message.sender_id === API.user.id && message.receiver_id === peerId)
        );
        if (belongsToOpenChat) {
            this.appendDirectMessage(message);
            if (message.receiver_id === API.user.id) {
                API.markMessagesRead(message.sender_id)
                    .then(() => this.loadConversations())
                    .catch(() => this.loadConversations());
                return;
            }
        }
        this.loadConversations();
    },

    clearDirectMessagesUI() {
        this.currentDmUserId = null;
        this.currentDmUser = null;
        const header = document.getElementById('dm-chat-header');
        if (header) header.textContent = 'Выберите собеседника';
        const messages = document.getElementById('dm-messages');
        if (messages) messages.innerHTML = '';
        const input = document.getElementById('dm-input');
        if (input) { input.value = ''; input.disabled = true; }
        const sendBtn = document.getElementById('dm-send-btn');
        if (sendBtn) sendBtn.disabled = true;
        const conversations = document.getElementById('dm-conversations');
        if (conversations) conversations.innerHTML = '';
        const results = document.getElementById('dm-search-results');
        if (results) results.innerHTML = '';
        const searchInput = document.getElementById('dm-user-search');
        if (searchInput) searchInput.value = '';
    },

    _bindDirectMessageEvents() {
        // --- Личные сообщения ---
        const dmSendBtn = document.getElementById('dm-send-btn');
        if(dmSendBtn) dmSendBtn.addEventListener('click', () => this.sendDirectMessage());
        const dmInput = document.getElementById('dm-input');
        if(dmInput) {
            dmInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.sendDirectMessage();
                }
            });
        }
        const dmSearchBtn = document.getElementById('dm-user-search-btn');
        if(dmSearchBtn) dmSearchBtn.addEventListener('click', () => this.searchDmUsers());
        const dmSearchInput = document.getElementById('dm-user-search');
        if(dmSearchInput) {
            dmSearchInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.searchDmUsers();
                }
            });
        }
    }
});
