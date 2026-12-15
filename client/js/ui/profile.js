// Авторизация и профиль пользователя.

Object.assign(UI, {

    updateProfileWidget() {
        const btn = document.getElementById('global-profile-btn');
        if (API.user) {
            if(btn) btn.style.display = 'block';
            const avatar = API.user.avatar || 'default.png';
            const img = document.getElementById('global-avatar');
            if(img) {
                // ИСПРАВЛЕНО: Используем def-av.png
                img.src = (avatar === 'default.png' || !avatar)
                    ? 'assets/def-av.png'
                    : `http://${window.location.hostname}:3000/uploads/${avatar}`;
            }
        } else {
            if(btn) btn.style.display = 'none';
        }
    },

    updateOnlinePresence(users, count) {
        this.onlineUsers = new Set((users || []).map(Number));
        this.onlineCount = typeof count === 'number' ? count : this.onlineUsers.size;
        this.onlinePresenceReceived = true;
        const counter = document.getElementById('online-count');
        if (counter) counter.textContent = `Онлайн: ${this.onlineCount}`;
        this.updateProfileOnlineStatus();
    },

    updateProfileOnlineStatus() {
        const el = document.getElementById('profile-online-status');
        if (!el || !this.currentProfileUserId) return;
        const online = this.onlinePresenceReceived
            ? this.onlineUsers.has(Number(this.currentProfileUserId))
            : this.currentProfileOnline;
        el.textContent = online ? '● В сети' : '● Не в сети';
        el.style.color = online ? '#9f9' : '#888';
    },

    showAuthScreen() {
        const modalTitle = document.getElementById('modal-title');
        const modalText = document.getElementById('modal-text');
        const btnContainer = document.getElementById('modal-buttons');
        const form = document.getElementById('auth-form');
        const modalOverlay = document.getElementById('modal-overlay');

        if(modalTitle) modalTitle.textContent = 'Профиль';
        if(modalText) modalText.textContent = 'Войдите или создайте аккаунт.';
        this._setAuthError('');

        if(btnContainer) {
            btnContainer.innerHTML = `
                <button id="btn-auth-register" class="menu-btn">Регистрация</button>
                <button id="btn-auth-login" class="menu-btn secondary">Вход</button>
            `;
        }

        if(form) form.style.display = 'none';
        if(modalOverlay) modalOverlay.classList.add('active');

        const btnLogin = document.getElementById('btn-auth-login');
        if(btnLogin) {
            btnLogin.onclick = () => {
                this._setAuthError('');
                if(btnContainer) btnContainer.style.display = 'none';
                if(form) form.style.display = 'flex';
                const authSubmit = document.getElementById('auth-submit');
                if(authSubmit) {
                    authSubmit.textContent = 'Войти';
                    authSubmit.onclick = async () => {
                        const nInput = document.getElementById('auth-nickname');
                        const pInput = document.getElementById('auth-password');
                        const n = nInput ? nInput.value.trim() : '';
                        const p = pInput ? pInput.value.trim() : '';
                        if (!n || !p) { this._setAuthError('Заполните все поля'); return; }
                        try {
                            await API.login(n, p);
                            this.hideModal();
                            this.updateProfileWidget();
                            this.showScreen('community');
                            this.switchCommunityTab('chat');
                        } catch (e) { this._setAuthError(e.message); }
                    };
                }
            };
        }

        const btnRegister = document.getElementById('btn-auth-register');
        if(btnRegister) {
            btnRegister.onclick = () => {
                this._setAuthError('');
                if(btnContainer) btnContainer.style.display = 'none';
                if(form) form.style.display = 'flex';
                const authSubmit = document.getElementById('auth-submit');
                if(authSubmit) {
                    authSubmit.textContent = 'Создать';
                    authSubmit.onclick = async () => {
                        const nInput = document.getElementById('auth-nickname');
                        const pInput = document.getElementById('auth-password');
                        const n = nInput ? nInput.value.trim() : '';
                        const p = pInput ? pInput.value.trim() : '';
                        if (!n || !p) { this._setAuthError('Заполните все поля'); return; }
                        try {
                            await API.register(n, p);
                            this.hideModal();
                            this.updateProfileWidget();
                            this.showScreen('community');
                            this.switchCommunityTab('chat');
                        } catch (e) { this._setAuthError(e.message); }
                    };
                }
            };
        }

        const authCancel = document.getElementById('auth-cancel');
        if(authCancel) {
            authCancel.onclick = () => {
                this.hideModal();
                this._setAuthError('');
                if(form) form.style.display = 'none';
                if(btnContainer) btnContainer.style.display = 'flex';
            };
        }
    },

    _setAuthError(message) {
        const el = document.getElementById('auth-error');
        if (!el) return;
        el.textContent = message || '';
        el.style.display = message ? 'block' : 'none';
    },

    // ИСПРАВЛЕНО: Логика Био (не сохраняем заглушку) и надежное отображение
    async showProfileScreen(user = null) {
        const targetUser = user || API.user;
        if (!targetUser) return;
        if (this.currentScreen && this.currentScreen !== 'profile') this._profileReturnScreen = this.currentScreen;
        this.showScreen('profile');

        const titleEl = document.getElementById('profile-title');
        if (titleEl) titleEl.textContent = user ? 'Профиль игрока' : 'Мой профиль';

        const nickEl = document.getElementById('profile-nickname');
        if (nickEl) nickEl.textContent = targetUser.nickname || 'Неизвестный';

        const bioEl = document.getElementById('profile-bio');
        if (bioEl) {
            // Если био пустое, value пустое (чтобы не сохранять заглушку), но placeholder показывает текст
            const bioText = targetUser.bio || '';
            bioEl.value = bioText;
            bioEl.placeholder = bioText ? '' : 'Информация не заполнена.';
        }

        const factionEl = document.getElementById('profile-faction');
        if (factionEl) factionEl.value = targetUser.favorite_faction || 'LAZAR';

        const avatarEl = document.getElementById('profile-avatar-preview');
        if (avatarEl) {
            const avatar = targetUser.avatar || 'default.png';
            // ИСПРАВЛЕНО: Используем def-av.png
            avatarEl.src = (avatar === 'default.png' || !avatar)
                ? 'assets/def-av.png'
                : `http://${window.location.hostname}:3000/uploads/${avatar}`;
        }

        const isOwner = !user || (API.user && user.id === API.user.id);
        const changeBtn = document.getElementById('btn-change-avatar');
        const saveBtn = document.getElementById('btn-save-profile');
        const logoutBtn = document.getElementById('btn-logout');

        if (changeBtn) changeBtn.style.display = isOwner ? 'block' : 'none';
        if (saveBtn) saveBtn.style.display = isOwner ? 'block' : 'none';
        if (logoutBtn) logoutBtn.style.display = isOwner ? 'block' : 'none';

        if (bioEl) bioEl.readOnly = !isOwner;
        if (factionEl) factionEl.disabled = !isOwner;
        this.currentProfileUserId = targetUser.id;
        this.currentProfileOnline = !!targetUser.online;
        this.updateProfileOnlineStatus();
    },

    async showUserProfileByName(nickname) {
        try {
            const users = await API.searchUsers(nickname);
            const user = users.find(u => u.nickname === nickname);
            if (!user) return;
            let fullUser = user;
            try {
                fullUser = await API.getUser(user.id);
            } catch (e) {
                console.error('Не удалось загрузить полный профиль пользователя:', e);
            }
            this.showProfileScreen(fullUser);
        } catch (e) { console.error(e); }
    },

    async showUserProfileById(userId) {
        try {
            const user = await API.getUser(userId);
            this.showProfileScreen(user);
        } catch (e) {
            this.showAlert('Не удалось открыть профиль', e.message);
        }
    },

    _bindProfileEvents() {
        // --- Профиль ---
        const globalProfileBtn = document.getElementById('global-profile-btn');
        if(globalProfileBtn) globalProfileBtn.addEventListener('click', () => this.showProfileScreen());

        const btnCloseProfile = document.getElementById('btn-close-profile');
        if(btnCloseProfile) btnCloseProfile.addEventListener('click', () => this.showScreen(this._profileReturnScreen || 'menu'));

        const btnChangeAvatar = document.getElementById('btn-change-avatar');
        if(btnChangeAvatar) btnChangeAvatar.addEventListener('click', () => {
            const input = document.getElementById('profile-avatar-input');
            if(input) input.click();
        });

        // ИСПРАВЛЕНО: Обновление профиля с перерисовкой и проверкой элементов
        const btnSaveProfile = document.getElementById('btn-save-profile');
        if(btnSaveProfile) {
            btnSaveProfile.addEventListener('click', async () => {
                const bioEl = document.getElementById('profile-bio');
                const factionEl = document.getElementById('profile-faction');
                const fileInput = document.getElementById('profile-avatar-input');

                const bio = bioEl ? bioEl.value : '';
                const faction = factionEl ? factionEl.value : 'LAZAR';
                const file = fileInput ? fileInput.files[0] : null;

                try {
                    const updatedUser = await API.updateProfile(bio, faction, file);
                    API.user = updatedUser; // Обновляем глобальный объект
                    this.showModal('Успех', 'Профиль обновлен!', [{label: 'ОК'}]);
                    this.updateProfileWidget();
                    this.showProfileScreen(); // Перерисовать профиль, чтобы увидеть изменения
                } catch (e) { this.showModal('Ошибка', e.message, [{label: 'ОК'}]); }
            });
        }

        const btnLogout = document.getElementById('btn-logout');
        if(btnLogout) btnLogout.addEventListener('click', () => {
            API.logout();
            this.clearDirectMessagesUI();
            this.updateProfileWidget();
            this.showScreen('menu');
        });
    }
});
