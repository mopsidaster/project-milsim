// Поиск игроков и друзья.

Object.assign(UI, {

    async loadPlayersList(query = '') {
        const results = document.getElementById('friend-search-results');
        if (!results) return;
        if (!API.user) {
            results.innerHTML = '';
            return;
        }
        const requestId = ++this._friendSearchRequestId;
        results.innerHTML = '<div style="color:#888; padding:10px;">Загрузка...</div>';
        try {
            const users = await API.searchUsers(query);
            if (requestId !== this._friendSearchRequestId) return;
            const filtered = users.filter(u => u.id !== API.user.id);
            results.innerHTML = `<h3>${query ? 'Результаты поиска:' : 'Все игроки:'}</h3>`;
            if (!filtered.length) {
                results.innerHTML += '<div style="color:#666; padding:10px;">Игроки не найдены</div>';
                return;
            }
            filtered.forEach(u => {
                const el = document.createElement('div');
                el.className = 'friend-item';
                const avatarUrl = (u.avatar && u.avatar !== 'default.png')
                    ? `http://${window.location.hostname}:3000/uploads/${u.avatar}`
                    : 'assets/def-av.png';
                el.innerHTML = `
                    <img src="${avatarUrl}" class="friend-avatar">
                    <span class="friend-name" style="flex-grow:1; min-width:0; color:#ddd; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${this.escapeHtml(u.nickname)}</span>
                    <span style="display:flex; gap:6px; flex-shrink:0;">
                        <button class="menu-btn secondary" data-action="profile" style="padding: 4px 8px; font-size:12px; width:auto;">Профиль</button>
                        <button class="menu-btn secondary" data-action="add" style="padding: 4px 8px; font-size:12px; width:auto;">В друзья</button>
                        <button class="menu-btn secondary" data-action="dm" style="padding: 4px 8px; font-size:12px; width:auto;">Написать</button>
                    </span>
                `;
                el.querySelector('.friend-name').addEventListener('click', () => this.showUserProfileById(u.id));
                el.querySelector('[data-action="profile"]').addEventListener('click', () => this.showUserProfileById(u.id));
                el.querySelector('[data-action="add"]').addEventListener('click', () => this.addFriend(u.id));
                el.querySelector('[data-action="dm"]').addEventListener('click', () => this.openDirectMessage(u.id));
                results.appendChild(el);
            });
        } catch (e) {
            if (requestId !== this._friendSearchRequestId) return;
            results.innerHTML = `<div style="color:#f44">Ошибка: ${this.escapeHtml(e.message)}</div>`;
        }
    },

    async loadFriends() {
        const list = document.getElementById('friends-list');
        if(!list) return;
        list.innerHTML = 'Загрузка...';
        try {
            const friends = await API.getFriends();
            if (!friends.length) {
                list.innerHTML = '<div style="color:#666; padding:20px;">У вас пока нет друзей</div>';
                return;
            }
            list.innerHTML = '';
            friends.forEach(f => {
                const el = document.createElement('div');
                el.className = 'friend-item';
                const avatar = f.avatar || 'default.png';
                // ИСПРАВЛЕНО: Используем def-av.png
                const avatarUrl = (avatar === 'default.png' || !avatar) ? 'assets/def-av.png' : `http://${window.location.hostname}:3000/uploads/${avatar}`;
                const isIncomingPending = f.status !== 'accepted' && f.direction === 'incoming';
                const statusText = f.status === 'accepted'
                    ? 'В друзьях'
                    : (f.direction === 'incoming' ? 'Входящая заявка' : 'Заявка отправлена');
                el.innerHTML = `
                    <img src="${avatarUrl}" class="friend-avatar">
                    <div style="flex-grow:1; min-width:0; display:flex; flex-direction:column; gap:2px;">
                        <span style="color:#ddd; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${this.escapeHtml(f.nickname)}</span>
                        <span style="font-size:12px; color:${f.status === 'accepted' ? '#9f9' : '#ff9'}">${statusText}</span>
                    </div>
                `;
                if (isIncomingPending) {
                    const actions = document.createElement('span');
                    actions.style.cssText = 'display:flex; gap:6px; flex-shrink:0;';
                    const acceptBtn = document.createElement('button');
                    acceptBtn.className = 'menu-btn secondary';
                    acceptBtn.style.cssText = 'padding: 4px 8px; font-size:12px; width:auto;';
                    acceptBtn.textContent = 'Принять';
                    acceptBtn.onclick = () => this.acceptFriendRequest(f.id);
                    const rejectBtn = document.createElement('button');
                    rejectBtn.className = 'menu-btn secondary';
                    rejectBtn.style.cssText = 'padding: 4px 8px; font-size:12px; width:auto; border-color:#733; color:#f88;';
                    rejectBtn.textContent = 'Отклонить';
                    rejectBtn.onclick = () => this.rejectFriendRequest(f.id);
                    actions.append(acceptBtn, rejectBtn);
                    el.appendChild(actions);
                } else {
                    const writeBtn = document.createElement('button');
                    writeBtn.className = 'menu-btn secondary';
                    writeBtn.style.cssText = 'padding: 4px 8px; font-size:12px; width:auto;';
                    writeBtn.textContent = 'Написать';
                    writeBtn.onclick = () => this.openDirectMessage(f.id);
                    el.appendChild(writeBtn);
                }
                list.appendChild(el);
            });
        } catch (e) {
            list.innerHTML = `<div style="color:#f44">Ошибка: ${this.escapeHtml(e.message)}</div>`;
        }
    },

    async addFriend(id) {
        try {
            await API.addFriend(id);
            this.showAlert('Готово', 'Заявка отправлена!');
        } catch (e) { this.showAlert('Ошибка', e.message); }
    },

    async acceptFriendRequest(friendId) {
        try {
            await API.acceptFriend(friendId);
            await this.loadFriends();
            this.loadConversations();
        } catch (e) { this.showAlert('Ошибка', e.message); }
    },

    async rejectFriendRequest(friendId) {
        try {
            await API.rejectFriend(friendId);
            await this.loadFriends();
        } catch (e) { this.showAlert('Ошибка', e.message); }
    },

    _bindFriendSearchEvents() {
        // --- Друзья / поиск игроков ---
        const friendSearchBtn = document.getElementById('friend-search-btn');
        const friendSearchInput = document.getElementById('friend-search-input');
        const runFriendSearch = () => {
            const q = friendSearchInput ? friendSearchInput.value.trim() : '';
            this.loadPlayersList(q);
        };
        if(friendSearchBtn) friendSearchBtn.addEventListener('click', runFriendSearch);
        if(friendSearchInput) {
            friendSearchInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    runFriendSearch();
                }
            });
            friendSearchInput.addEventListener('input', () => {
                clearTimeout(this._friendSearchTimer);
                this._friendSearchTimer = setTimeout(runFriendSearch, 300);
            });
        }
    }
});
