const UI = {
    screens: {}, editor: null, currentMapName: null, currentPlayerTeam: null,
    currentMapData: null, distributeIndex: 0, distributeSoldiers: [], _msgTimer: null,
    selectedDistributeSoldier: null, rpgAssigned: false, modalResolver: null,

    selectedSetupMode: 'DM',
    selectedSetupSize: { w: 32, h: 32, label: '32×32', enabled: true },
    selectedSetupTeam: { id: 'small', soldiers: 5, btr: 1, label: '5 солдат + 1 БТР', roles: { COMMANDER: 1, SCOUT: 1, ASSAULT: 2, MEDIC: 1 } },

    init(editor) {
        window.currentUI = this;
        this.editor = editor;
        this.screens = {
            menu:        document.getElementById('screen-menu'),
            settings:    document.getElementById('screen-settings'),
            community:   document.getElementById('screen-community'),
            profile:     document.getElementById('screen-profile'),
            editorMenu:  document.getElementById('screen-editor-menu'),
            mapSetup:    document.getElementById('screen-map-setup'),
            maps:        document.getElementById('screen-maps'),
            editor:      document.getElementById('screen-editor'),
            teamSelect:  document.getElementById('screen-team-select'),
            distribute:  document.getElementById('screen-distribute'),
            game:        document.getElementById('screen-game')
        };

        // --- Параллакс для фона ---
        let mouseX = 0, mouseY = 0;
        let bgX = 0, bgY = 0;

        document.addEventListener('mousemove', (e) => {
            // Вычисляем смещение (в пределах 20px)
            mouseX = (e.clientX / window.innerWidth - 0.5) * 20;
            mouseY = (e.clientY / window.innerHeight - 0.5) * 20;
        });

        function animateParallax() {
            bgX += (mouseX - bgX) * 0.05;
            bgY += (mouseY - bgY) * 0.05;
            // Применяем ко всем экранам с классом bg-parallax
            const screens = document.querySelectorAll('.bg-parallax, #screen-menu, #screen-settings, #screen-community, #screen-editor-menu, #screen-map-setup, #screen-maps, #screen-team-select');
            screens.forEach(s => {
                s.style.backgroundPosition = `calc(50% + ${bgX}px) calc(50% + ${bgY}px)`;
            });
            requestAnimationFrame(animateParallax);
        }
        animateParallax();

        // --- Инициализация звука ---
        const initAudioOnce = () => {
            if (Assets.musicVolume > 0 && !Assets.currentMenuMusic) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
            document.removeEventListener('click', initAudioOnce);
        };
        document.addEventListener('click', initAudioOnce);

        // --- Настройки ---
        const volMusic = document.getElementById('vol-music');
        const volSfx = document.getElementById('vol-sfx');
        const volUi = document.getElementById('vol-ui');
        const volMusicVal = document.getElementById('vol-music-val');
        const volSfxVal = document.getElementById('vol-sfx-val');
        const volUiVal = document.getElementById('vol-ui-val');

        if(volMusic) {
            volMusic.value = Assets.musicVolume;
            volSfx.value = Assets.sfxVolume;
            volUi.value = Assets.uiVolume;
            volMusicVal.textContent = Math.round(Assets.musicVolume * 100) + '%';
            volSfxVal.textContent = Math.round(Assets.sfxVolume * 100) + '%';
            volUiVal.textContent = Math.round(Assets.uiVolume * 100) + '%';

            volMusic.addEventListener('input', (e) => { Assets.setMusicVolume(parseFloat(e.target.value)); volMusicVal.textContent = Math.round(e.target.value * 100) + '%'; });
            volSfx.addEventListener('input', (e) => { Assets.setSfxVolume(parseFloat(e.target.value)); volSfxVal.textContent = Math.round(e.target.value * 100) + '%'; });
            volUi.addEventListener('input', (e) => { Assets.setUiVolume(parseFloat(e.target.value)); volUiVal.textContent = Math.round(e.target.value * 100) + '%'; });
        }

        document.getElementById('btn-skip-track').addEventListener('click', () => { Assets.stopMusic(); Assets.currentMenuMusic = Assets.playRandomMenuMusic(); });
        document.getElementById('btn-close-settings').addEventListener('click', () => this.showScreen('menu'));

        // --- Меню ---
        document.getElementById('btn-new-game').addEventListener('click', () => {
            this.showScreen('maps');
            document.getElementById('maps-title').textContent = "Выбор карты для игры";
            this.renderMapList(true);
        });
        document.getElementById('btn-editor').addEventListener('click', () => this.showScreen('editorMenu'));
        document.getElementById('btn-settings').addEventListener('click', () => this.showScreen('settings'));

        document.getElementById('btn-community').addEventListener('click', () => {
            if (!API.user) this.showAuthScreen();
            else { this.showScreen('community'); this.switchCommunityTab('chat'); }
        });

        // --- Профиль ---
        document.getElementById('global-profile-btn').addEventListener('click', () => this.showProfileScreen());
        document.getElementById('btn-community-back').addEventListener('click', () => this.showScreen('menu'));
        document.getElementById('btn-close-profile').addEventListener('click', () => this.showScreen('menu'));

        document.getElementById('btn-change-avatar').addEventListener('click', () => document.getElementById('profile-avatar-input').click());
        document.getElementById('btn-save-profile').addEventListener('click', async () => {
            const bio = document.getElementById('profile-bio').value;
            const faction = document.getElementById('profile-faction').value;
            const file = document.getElementById('profile-avatar-input').files[0];
            try {
                await API.updateProfile(bio, faction, file);
                this.showModal('Успех', 'Профиль обновлен!', [{label: 'ОК'}]);
                this.updateProfileWidget();
            } catch (e) { this.showModal('Ошибка', e.message, [{label: 'ОК'}]); }
        });
        document.getElementById('btn-logout').addEventListener('click', () => {
            API.logout();
            this.updateProfileWidget();
            this.showScreen('menu');
        });

        // --- Вкладки ---
        document.querySelectorAll('.community-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchCommunityTab(tab.dataset.tab));
        });

        // --- Чат ---
        document.getElementById('chat-send-btn').addEventListener('click', () => {
            const input = document.getElementById('chat-input');
            if (input.value.trim() && API.user) {
                API.sendChatMessage(input.value.trim());
                input.value = '';
            }
        });
        document.getElementById('chat-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') document.getElementById('chat-send-btn').click();
        });

        // --- Друзья ---
        document.getElementById('friend-search-btn').addEventListener('click', async () => {
            const q = document.getElementById('friend-search-input').value.trim();
            if (!q) return;
            try {
                const users = await API.searchUsers(q);
                const list = document.getElementById('friends-list');
                list.innerHTML = '<h3>Результаты поиска:</h3>';
                users.forEach(u => {
                    if (u.id === API.user.id) return;
                    const el = document.createElement('div');
                    el.className = 'friend-item';
                    el.innerHTML = `
                        <img src="${u.avatar && u.avatar !== 'default.png' ? `http://${window.location.hostname}:3000/uploads/${u.avatar}` : 'assets/def-av.png'}" class="friend-avatar">
                        <span style="flex-grow:1">${u.nickname}</span>
                        <button class="menu-btn secondary" style="padding: 4px 8px; font-size:12px;" onclick="window.currentUI.addFriend(${u.id})">В друзья</button>
                    `;
                    list.appendChild(el);
                });
            } catch (e) { alert(e.message); }
        });

        // --- Редактор ---
        document.getElementById('btn-editor-new').addEventListener('click', () => { this.showScreen('mapSetup'); this.renderMapSetup(); });
        document.getElementById('btn-editor-edit').addEventListener('click', () => {
            this.showScreen('maps');
            document.getElementById('maps-title').textContent = "Выбор карты для редактирования";
            this.renderMapList(false);
        });
        document.getElementById('btn-editor-back').addEventListener('click', () => this.showScreen('menu'));

        document.getElementById('btn-cancel-map-setup').addEventListener('click', () => this.showScreen('editorMenu'));
        document.getElementById('btn-confirm-map-setup').addEventListener('click', () => {
            const name = prompt('Название новой карты:', 'Карта ' + (Storage.listMapNames().length + 1));
            if (!name || Storage.hasMap(name)) return;
            const map = new GameMap(this.selectedSetupSize.w, this.selectedSetupSize.h);
            this.openEditor(map, name, this.selectedSetupMode, this.selectedSetupSize, this.selectedSetupTeam);
        });

        document.getElementById('btn-create-map').addEventListener('click', () => { this.showScreen('mapSetup'); this.renderMapSetup(); });
        document.getElementById('btn-back-to-menu').addEventListener('click', () => this.showScreen('editorMenu'));

        document.getElementById('btn-save-map').addEventListener('click', () => {
            Storage.saveMap(this.editor.mapName, this.editor.map);
            this.showModal('Успех', 'Карта сохранена локально!', [{ label: 'ОК' }]);
        });

        document.getElementById('btn-publish-map').addEventListener('click', () => {
            if (!API.user) return this.showAuthScreen();
            this.uploadMapToCommunity(this.editor.map);
        });

        document.getElementById('btn-export-map').addEventListener('click', () => { if (this.editor) Storage.exportMap(this.editor.map); });

        const fileInput = document.getElementById('import-map-file');
        document.getElementById('btn-import-map').addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                Storage.importMap(e.target.files[0], (map) => this.openEditor(map, 'Импорт', 'DM', CONFIG.MAP_SIZES[0], CONFIG.TEAM_SIZES[0]));
            }
            fileInput.value = '';
        });
        document.getElementById('btn-exit-editor').addEventListener('click', () => this.showScreen('editorMenu'));

        // --- Игра ---
        document.getElementById('btn-team-lazar').addEventListener('click', () => this.startDistribute('LAZAR'));
        document.getElementById('btn-team-cerber').addEventListener('click', () => this.startDistribute('CERBER'));
        document.getElementById('btn-back-from-team').addEventListener('click', () => this.showScreen('maps'));

        document.getElementById('btn-finish-distribute').addEventListener('click', () => this.finishDistribute());
        document.getElementById('btn-cancel-distribute').addEventListener('click', () => this.showScreen('menu'));

        document.getElementById('btn-end-turn').addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.endPlayerTurn(); });
        document.getElementById('btn-reset-camera').addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.resetCamera(); });

        document.getElementById('btn-quit-game').addEventListener('click', async () => {
            if (await this.showConfirm('Сдаться?', 'Вы уверены, что хотите выйти в меню?')) {
                if (window.currentGameInstance) window.currentGameInstance.destroy();
                this.showScreen('menu');
            }
        });

        document.getElementById('btn-overlay-menu').addEventListener('click', () => {
            document.getElementById('game-overlay').classList.remove('active');
            if (window.currentGameInstance) window.currentGameInstance.destroy();
            this.showScreen('menu');
        });

        document.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.setActionMode(btn.dataset.action); });
        });

        document.getElementById('modal-overlay').addEventListener('click', (e) => {
            if (e.target.id === 'modal-overlay' && this.modalResolver) {
                this.modalResolver(false);
                this.hideModal();
            }
        });

        this._buildTools();
        this.updateProfileWidget();

        API.connectChat((data) => {
            if (data.type === 'history') {
                const chatBox = document.getElementById('chat-messages');
                if (chatBox) {
                    chatBox.innerHTML = '';
                    data.messages.forEach(msg => this.appendChatMessage(msg.nickname, msg.message));
                }
            } else if (data.type === 'chat') {
                this.appendChatMessage(data.nickname, data.message);
            }
        });
    },

    updateProfileWidget() {
        const btn = document.getElementById('global-profile-btn');
        if (API.user) {
            btn.style.display = 'block';
            const avatar = API.user.avatar || 'default.png';
            document.getElementById('global-avatar').src = (avatar === 'default.png' || !avatar)
                ? 'assets/def-av.png'
                : `http://${window.location.hostname}:3000/uploads/${avatar}`;
        } else {
            btn.style.display = 'none';
        }
    },

    showAuthScreen() {
        document.getElementById('modal-title').textContent = 'Профиль';
        document.getElementById('modal-text').textContent = 'Войдите или создайте аккаунт.';
        const btnContainer = document.getElementById('modal-buttons');

        // Регистрация первая (и с тем же размером, что и Вход)
        btnContainer.innerHTML = `
            <button id="btn-auth-register" class="menu-btn">Регистрация</button>
            <button id="btn-auth-login" class="menu-btn secondary">Вход</button>
        `;

        const form = document.getElementById('auth-form');
        form.style.display = 'none';
        document.getElementById('modal-overlay').classList.add('active');

        document.getElementById('btn-auth-login').onclick = () => {
            btnContainer.style.display = 'none';
            form.style.display = 'flex';
            document.getElementById('auth-submit').textContent = 'Войти';
            document.getElementById('auth-submit').onclick = async () => {
                const n = document.getElementById('auth-nickname').value.trim();
                const p = document.getElementById('auth-password').value.trim();
                if (!n || !p) return alert('Заполните все поля');
                try {
                    await API.login(n, p);
                    this.hideModal();
                    this.updateProfileWidget();
                    this.showScreen('community');
                    this.switchCommunityTab('chat');
                } catch (e) { alert(e.message); }
            };
        };

        document.getElementById('btn-auth-register').onclick = () => {
            btnContainer.style.display = 'none';
            form.style.display = 'flex';
            document.getElementById('auth-submit').textContent = 'Создать';
            document.getElementById('auth-submit').onclick = async () => {
                const n = document.getElementById('auth-nickname').value.trim();
                const p = document.getElementById('auth-password').value.trim();
                if (!n || !p) return alert('Заполните все поля');
                try {
                    await API.register(n, p);
                    this.hideModal();
                    this.updateProfileWidget();
                    this.showScreen('community');
                    this.switchCommunityTab('chat');
                } catch (e) { alert(e.message); }
            };
        };

        document.getElementById('auth-cancel').onclick = () => {
            this.hideModal();
            document.getElementById('auth-form').style.display = 'none';
            btnContainer.style.display = 'flex';
        };
    },

    async showProfileScreen(user = null) {
        const targetUser = user || API.user;
        if (!targetUser) return;

        this.showScreen('profile');
        document.getElementById('profile-title').textContent = user ? 'Профиль игрока' : 'Мой профиль';
        document.getElementById('profile-nickname').textContent = targetUser.nickname || 'Неизвестный';
        document.getElementById('profile-bio').value = targetUser.bio || 'Информация не заполнена.';
        document.getElementById('profile-faction').value = targetUser.favorite_faction || 'LAZAR';

        const avatar = targetUser.avatar || 'default.png';
        document.getElementById('profile-avatar-preview').src = (avatar === 'default.png' || !avatar)
            ? 'assets/def-av.png'
            : `http://${window.location.hostname}:3000/uploads/${avatar}`;

        // Если смотрим чужой профиль — скрываем кнопки редактирования
        const isOwner = !user || (API.user && user.id === API.user.id);
        document.getElementById('btn-change-avatar').style.display = isOwner ? 'block' : 'none';
        document.getElementById('btn-save-profile').style.display = isOwner ? 'block' : 'none';
        document.getElementById('btn-logout').style.display = isOwner ? 'block' : 'none';
        document.getElementById('profile-bio').readOnly = !isOwner;
        document.getElementById('profile-faction').disabled = !isOwner;
    },

    switchCommunityTab(tabName) {
        document.querySelectorAll('.community-tab').forEach(t => t.classList.remove('active'));
        const tabBtn = document.querySelector(`.community-tab[data-tab="${tabName}"]`);
        if (tabBtn) tabBtn.classList.add('active');

        document.querySelectorAll('.community-tab-content').forEach(c => c.classList.remove('active'));
        const content = document.getElementById(`community-tab-${tabName}`);
        if (content) content.classList.add('active');

        if (tabName === 'friends') this.loadFriends();
        if (tabName === 'maps') this.loadCommunityMaps();
    },

    appendChatMessage(nickname, message) {
        const chatBox = document.getElementById('chat-messages');
        if (!chatBox) return;
        const el = document.createElement('div');
        el.className = 'chat-msg';
        el.innerHTML = `<strong onclick="window.currentUI.showUserProfileByName('${nickname}')">${nickname}</strong>: ${message}`;
        chatBox.appendChild(el);
        chatBox.scrollTop = chatBox.scrollHeight;
    },

    async showUserProfileByName(nickname) {
        try {
            const users = await API.searchUsers(nickname);
            const user = users.find(u => u.nickname === nickname);
            if (user) this.showProfileScreen(user);
        } catch (e) { console.error(e); }
    },

    async loadFriends() {
        const list = document.getElementById('friends-list');
        list.innerHTML = 'Загрузка...';
        try {
            const friends = await API.getFriends();
            list.innerHTML = friends.length ? '' : '<div style="color:#666; padding:20px;">У вас пока нет друзей</div>';
            friends.forEach(f => {
                const el = document.createElement('div');
                el.className = 'friend-item';
                const avatar = f.avatar || 'default.png';
                el.innerHTML = `
                    <img src="${(avatar === 'default.png' || !avatar) ? 'assets/def-av.png' : `http://${window.location.hostname}:3000/uploads/${avatar}`}" class="friend-avatar">
                    <span style="flex-grow:1">${f.nickname}</span>
                    <span style="font-size:12px; color:${f.status === 'accepted' ? '#9f9' : '#ff9'}">${f.status === 'accepted' ? 'В друзьях' : 'Заявка'}</span>
                `;
                list.appendChild(el);
            });
        } catch (e) {
            list.innerHTML = `<div style="color:#f44">Ошибка: ${e.message}</div>`;
        }
    },

    async addFriend(id) {
        try {
            await API.addFriend(id);
            alert('Заявка отправлена!');
        } catch (e) { alert(e.message); }
    },

    async loadCommunityMaps() {
        const list = document.getElementById('community-maps-list');
        list.innerHTML = 'Загрузка...';
        try {
            const maps = await API.getCommunityMaps();
            list.innerHTML = maps.length ? '' : '<div style="color:#666; padding:20px;">Карт пока нет</div>';
            maps.forEach(m => {
                const el = document.createElement('div');
                el.className = 'map-card';
                el.innerHTML = `
                    <div style="font-weight:bold; color:#9f9; font-size:16px;">${m.name}</div>
                    <div style="font-size:12px; color:#aaa; margin: 5px 0;">Автор: ${m.author} | Рейтинг: ${m.avg_rating ? m.avg_rating.toFixed(1) : 'Нет'}★</div>
                    <button class="menu-btn secondary" style="margin-top:5px; font-size:12px; padding: 4px 10px;" onclick="window.currentUI.downloadCommunityMap(${m.id})">Скачать и играть</button>
                    <button class="menu-btn secondary review-btn" onclick="window.currentUI.showMapReviews(${m.id})">Отзывы</button>
                `;
                list.appendChild(el);
            });
        } catch (e) {
            list.innerHTML = `<div style="color:#f44">Ошибка: ${e.message}</div>`;
        }
    },

    async downloadCommunityMap(mapId) {
        try {
            const mapData = await API.getMapDetails(mapId);
            const blob = new Blob([JSON.stringify(mapData.data)], {type: 'application/json'});
            Storage.importMap(blob, (map) => {
                this.currentMapName = mapData.name;
                this.currentMapData = map;
                this.showScreen('teamSelect');
            });
        } catch (e) { alert('Ошибка загрузки карты: ' + e.message); }
    },

    async showMapReviews(mapId) {
        try {
            const reviews = await API.getMapReviews(mapId);
            let html = '<div style="text-align: left; max-height: 300px; overflow-y: auto;">';
            if (reviews.length === 0) {
                html += '<div style="color: #666;">Пока нет отзывов. Будьте первым!</div>';
            } else {
                reviews.forEach(r => {
                    html += `
                        <div style="background: #222; padding: 10px; margin-bottom: 5px; border-radius: 4px;">
                            <div style="color: #9f9; font-weight: bold;">${r.nickname} <span style="color: #ff9; float: right;">${'★'.repeat(r.rating)}</span></div>
                            <div style="font-size: 13px; margin-top: 4px;">${r.comment || 'Без комментария'}</div>
                        </div>
                    `;
                });
            }
            html += '</div>';

            // Добавляем форму для отзыва
            html += `
                <div style="margin-top: 15px; border-top: 1px solid #444; padding-top: 15px;">
                    <h3 style="margin-bottom: 5px;">Оставить отзыв</h3>
                    <select id="review-rating" style="width: 100%; margin-bottom: 10px; padding: 8px; background: #222; color: #fff; border: 1px solid #444;">
                        <option value="5">5 ★ - Отлично</option>
                        <option value="4">4 ★ - Хорошо</option>
                        <option value="3">3 ★ - Нормально</option>
                        <option value="2">2 ★ - Плохо</option>
                        <option value="1">1 ★ - Ужасно</option>
                    </select>
                    <textarea id="review-comment" placeholder="Ваш комментарий..." style="width: 100%; height: 60px; background: #222; color: #fff; border: 1px solid #444; padding: 8px; margin-bottom: 10px; font-family: inherit;"></textarea>
                    <button id="btn-submit-review" class="menu-btn" style="width: 100%;">Отправить</button>
                </div>
            `;

            this.showModal('Отзывы о карте', html, [{ label: 'Закрыть' }]);

            document.getElementById('btn-submit-review').onclick = async () => {
                const rating = parseInt(document.getElementById('review-rating').value);
                const comment = document.getElementById('review-comment').value.trim();
                try {
                    await API.reviewMap(mapId, rating, comment);
                    this.hideModal();
                    this.loadCommunityMaps(); // Обновляем список
                } catch (e) { alert(e.message); }
            };
        } catch (e) { alert(e.message); }
    },

    async uploadMapToCommunity(map) {
        const name = prompt('Название карты для сообщества:', this.editor.mapName);
        if (!name) return;
        const desc = prompt('Описание карты (необязательно):', '');
        try {
            await API.uploadMap(name, desc, map.toJSON());
            this.showModal('Успех', 'Карта успешно опубликована в Сообществе!', [{label: 'ОК'}]);
        } catch (e) { alert(e.message); }
    },

    // ... (остальные методы renderMapSetup, _buildTools, renderMapList, openEditor, startDistribute, renderDistributeUI, finishDistribute, renderGameState, renderSoldierInfo, showMessage, showModal, hideModal, showConfirm, showGameOver, showScreen — такие же, как в предыдущем полном файле)

    // Я даю полный код, чтобы не было путаницы

    renderMapSetup() {
        const modeBox = document.getElementById('mode-select');
        modeBox.innerHTML = '';
        CONFIG.GAME_MODES.forEach(mode => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn' + (mode.id === this.selectedSetupMode ? ' active' : '') + (mode.enabled ? '' : ' disabled');
            btn.textContent = mode.label;
            if (mode.enabled) btn.onclick = () => { this.selectedSetupMode = mode.id; this.renderMapSetup(); };
            else btn.disabled = true;
            modeBox.appendChild(btn);
        });

        const sizeBox = document.getElementById('size-select');
        sizeBox.innerHTML = '';
        CONFIG.MAP_SIZES.forEach(size => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn' + (size.w === this.selectedSetupSize.w ? ' active' : '') + (size.enabled ? '' : ' disabled');
            btn.textContent = size.label;
            if (size.enabled) btn.onclick = () => { this.selectedSetupSize = size; this.renderMapSetup(); };
            else btn.disabled = true;
            sizeBox.appendChild(btn);
        });

        const teamBox = document.getElementById('team-select');
        teamBox.innerHTML = '';
        CONFIG.TEAM_SIZES.forEach(team => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn' + (team.id === this.selectedSetupTeam.id ? ' active' : '') + (team.enabled ? '' : ' disabled');
            btn.textContent = team.label;
            if (team.enabled) btn.onclick = () => { this.selectedSetupTeam = team; this.renderMapSetup(); };
            else btn.disabled = true;
            teamBox.appendChild(btn);
        });
    },

    _buildTools() {
        const list = document.getElementById('tool-list');
        if (!list) return;
        list.innerHTML = '';

        const baseTiles = ['GRASS', 'FOREST', 'HOUSE', 'WATER'];
        baseTiles.forEach(type => {
            const def = TILE_TYPES[type];
            const btn = this._createToolButton(type, def.label, def.color);
            list.appendChild(btn);
        });

        const roadContainer = document.createElement('div');
        roadContainer.className = 'dropdown-container';
        const roadBtn = document.createElement('button');
        roadBtn.className = 'tool-btn dropdown-toggle';
        roadBtn.innerHTML = `<span class="swatch" style="background:#888"></span>Дороги ▾`;
        let currentRoadType = 'ROAD1';
        this.editor.setTool(currentRoadType);

        roadBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const menu = roadContainer.querySelector('.dropdown-menu');
            document.querySelectorAll('.dropdown-menu').forEach(m => { if(m !== menu) m.classList.remove('show'); });
            menu.classList.toggle('show');
        });

        const roadMenu = document.createElement('div');
        roadMenu.className = 'dropdown-menu';
        ['ROAD1', 'ROAD2', 'ROAD_R1', 'ROAD_R2', 'ROAD_R3', 'ROAD_R4', 'ROAD_C'].forEach(type => {
            const def = TILE_TYPES[type];
            const item = document.createElement('button');
            item.className = 'tool-btn dropdown-item';
            item.innerHTML = `<span class="swatch" style="background:#888"></span>${def.label}`;
            item.onclick = (e) => {
                e.stopPropagation();
                currentRoadType = type;
                roadBtn.innerHTML = `<span class="swatch" style="background:#888"></span>${def.label} ▾`;
                roadMenu.classList.remove('show');
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                roadBtn.classList.add('active');
                this.editor.setTool(type);
            };
            roadMenu.appendChild(item);
        });

        roadContainer.appendChild(roadBtn);
        roadContainer.appendChild(roadMenu);
        list.appendChild(roadContainer);

        const hr = document.createElement('hr');
        list.appendChild(hr);
        const label = document.createElement('div');
        label.style.cssText = 'font-size:12px;text-align:center;color:#888;margin:6px 0;';
        label.textContent = 'Юниты';
        list.appendChild(label);

        ['LAZAR', 'CERBER'].forEach(team => {
            const teamContainer = document.createElement('div');
            teamContainer.className = 'dropdown-container';

            const teamBtn = document.createElement('button');
            teamBtn.className = 'tool-btn dropdown-toggle';
            teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>Юниты ${TEAMS[team].name} ▾`;

            teamBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const menu = teamContainer.querySelector('.dropdown-menu');
                document.querySelectorAll('.dropdown-menu').forEach(m => { if(m !== menu) m.classList.remove('show'); });
                menu.classList.toggle('show');
            });

            const teamMenu = document.createElement('div');
            teamMenu.className = 'dropdown-menu';

            ['COMMANDER', 'SCOUT', 'ASSAULT', 'MEDIC'].forEach(role => {
                const item = document.createElement('button');
                item.className = 'tool-btn dropdown-item';
                item.dataset.type = `SOLDIER_${team}_${role}`;
                item.textContent = CLASSES[role].label;
                item.onclick = (e) => {
                    e.stopPropagation();
                    teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>${CLASSES[role].label} (${TEAMS[team].name}) ▾`;
                    teamMenu.classList.remove('show');
                    document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                    teamBtn.classList.add('active');
                    this.editor.setTool(`SOLDIER_${team}_${role}`);
                };
                teamMenu.appendChild(item);
            });

            const btrItem = document.createElement('button');
            btrItem.className = 'tool-btn dropdown-item';
            btrItem.dataset.type = `SOLDIER_${team}_BTR`;
            btrItem.textContent = 'БТР';
            btrItem.onclick = (e) => {
                e.stopPropagation();
                teamBtn.innerHTML = `<span class="swatch" style="background:${team==='LAZAR'?'#4af':'#f44'}"></span>БТР (${TEAMS[team].name}) ▾`;
                teamMenu.classList.remove('show');
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                teamBtn.classList.add('active');
                this.editor.setTool(`SOLDIER_${team}_BTR`);
            };
            teamMenu.appendChild(btrItem);

            teamContainer.appendChild(teamBtn);
            teamContainer.appendChild(teamMenu);
            list.appendChild(teamContainer);
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.dropdown-container')) {
                document.querySelectorAll('.dropdown-menu').forEach(m => m.classList.remove('show'));
            }
        });
    },

    _createToolButton(type, label, color) {
        const btn = document.createElement('button');
        btn.className = 'tool-btn' + (type === DEFAULT_TILE ? ' active' : '');
        btn.dataset.type = type;
        btn.innerHTML = `<span class="swatch" style="background:${color}"></span>${label}`;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            if (!this.editor) return;
            document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            this.editor.setTool(type);
        });
        return btn;
    },

    renderMapList(forGame = false) {
        const list = document.getElementById('map-list');
        list.innerHTML = '';
        const names = Storage.listMapNames();
        if (names.length === 0) {
            list.innerHTML = '<div style="padding:20px;text-align:center;color:#666">Нет карт</div>';
            return;
        }

        names.forEach(name => {
            const item = document.createElement('div');
            item.className = 'map-item';
            item.innerHTML = `<span class="map-name">${name}</span>`;

            if (forGame) {
                item.addEventListener('click', () => {
                    const map = Storage.loadMap(name);
                    if (!map) return;
                    if (!map.soldiers.some(s => s.team === 'LAZAR') || !map.soldiers.some(s => s.team === 'CERBER')) {
                        this.showModal('Ошибка', 'На карте должны быть юниты обеих команд!', [{label: 'ОК'}]);
                        return;
                    }
                    this.currentMapName = name; this.currentMapData = map;
                    this.showScreen('teamSelect');
                });
            } else {
                const actions = document.createElement('div');
                actions.className = 'map-actions';

                const editBtn = document.createElement('button');
                editBtn.textContent = 'Изменить';
                editBtn.onclick = (e) => {
                    e.stopPropagation();
                    const m = Storage.loadMap(name);
                    if(m) this.openEditor(m, name, 'DM', CONFIG.MAP_SIZES[0], CONFIG.TEAM_SIZES[0]);
                };

                const delBtn = document.createElement('button');
                delBtn.textContent = 'Удалить';
                delBtn.onclick = async (e) => {
                    e.stopPropagation();
                    if (await this.showConfirm('Удаление', `Удалить карту «${name}»?`)) {
                        Storage.deleteMap(name);
                        this.renderMapList(false);
                    }
                };

                actions.appendChild(editBtn);
                actions.appendChild(delBtn);
                item.appendChild(actions);
            }
            list.appendChild(item);
        });
    },

    openEditor(map, name, mode, size, teamSize) {
        this.showScreen('editor');
        this.editor.setMap(map, name, mode, size, teamSize);
        document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
        const gb = document.querySelector('#tool-list .tool-btn[data-type="GRASS"]'); if(gb) gb.classList.add('active');
        this.editor.setTool(DEFAULT_TILE);
    },

    startDistribute(team) {
        this.currentPlayerTeam = team;
        const enemyTeam = team === 'LAZAR' ? 'CERBER' : 'LAZAR';
        this.currentMapData = Storage.loadMap(this.currentMapName);

        const teamSize = this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const roles = teamSize.roles;

        this.distributeSoldiers = this.currentMapData.soldiers.filter(s => s.team === team && !s.isVehicle);
        this.selectedDistributeSoldier = null;
        this.rpgAssigned = false;

        this.distributeSoldiers.forEach(s => {
            s.weaponType = 'AK74';
            s.classType = 'ASSAULT';
        });

        const enemies = this.currentMapData.soldiers.filter(s => s.team === enemyTeam && !s.isVehicle);
        const classes = Object.keys(CLASSES).filter(c => c !== 'COMMANDER');
        const weapons = ['AK74', 'MOSIN', 'MP5'];
        let enemyRpg = false;
        enemies.forEach(e => {
            e.applyClass(classes[Math.floor(Math.random() * classes.length)]);
            if (!enemyRpg && Math.random() > 0.7) {
                e.applyWeapon('RPG7');
                enemyRpg = true;
            } else {
                e.applyWeapon(weapons[Math.floor(Math.random() * weapons.length)]);
            }
        });

        this.showScreen('distribute');
        this.renderDistributeUI();
    },

    renderDistributeUI() {
        const body = document.getElementById('distribute-body');
        body.innerHTML = '';
        const controls = document.getElementById('distribute-controls');
        controls.classList.remove('visible');

        const teamSize = this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const limits = teamSize.roles;

        this.distributeSoldiers.forEach((s, index) => {
            const card = document.createElement('div');
            card.className = 'soldier-card' + (this.selectedDistributeSoldier === s ? ' active' : '');
            const isReady = s.classType && s.weaponType;

            card.innerHTML = `
                <img src="assets/soldiers/${s.team.toLowerCase()}-s.png" alt="Soldier">
                <div class="soldier-name">Солдат ${index + 1}</div>
                <div class="soldier-status ${isReady ? 'ready' : ''}">
                    ${isReady ? CLASSES[s.classType].label + ' / ' + WEAPONS[s.weaponType].name : 'Не настроен'}
                </div>
            `;

            card.addEventListener('click', () => {
                this.selectedDistributeSoldier = s;
                this.renderDistributeUI();
            });
            body.appendChild(card);
        });

        if (this.selectedDistributeSoldier) {
            controls.classList.add('visible');
            const s = this.selectedDistributeSoldier;
            document.getElementById('distribute-controls-title').textContent =
                `Настройка: Солдат ${this.distributeSoldiers.indexOf(s) + 1}`;

            const classRow = document.getElementById('class-select-row');
            classRow.innerHTML = '';
            Object.entries(CLASSES).forEach(([key, val]) => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn class-btn' + (s.classType === key ? ' active' : '');
                btn.textContent = val.label;

                const currentCount = this.distributeSoldiers.filter(sold => sold.classType === key).length;
                if (key !== s.classType && currentCount >= (limits[key] || 0)) {
                    btn.classList.add('disabled');
                }

                btn.onclick = () => {
                    if (key !== s.classType && currentCount >= (limits[key] || 0)) return;
                    s.applyClass(key);
                    this.renderDistributeUI();
                };
                classRow.appendChild(btn);
            });

            const weaponRow = document.getElementById('weapon-select-row');
            weaponRow.innerHTML = '';
            Object.entries(WEAPONS).forEach(([key, val]) => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn weapon-btn' + (s.weaponType === key ? ' active' : '');
                btn.textContent = val.name;

                if (key === 'RPG7' && this.rpgAssigned && s.weaponType !== 'RPG7') btn.classList.add('disabled');

                btn.onclick = () => {
                    if (key === 'RPG7' && this.rpgAssigned && s.weaponType !== 'RPG7') return;
                    if (key === 'RPG7') this.rpgAssigned = true;
                    else if (s.weaponType === 'RPG7') this.rpgAssigned = false;
                    s.applyWeapon(key);
                    this.renderDistributeUI();
                };
                weaponRow.appendChild(btn);
            });
        }

        const allReady = this.distributeSoldiers.every(s => s.classType && s.weaponType);
        document.getElementById('btn-finish-distribute').style.display = allReady ? 'block' : 'none';
    },

    finishDistribute() {
        this.showScreen('game');
        const teamSize = this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const game = new Game(document.getElementById('game-canvas'), this.currentMapData, this.currentPlayerTeam, teamSize);
        window.currentGameInstance = game;
        game.onStateChange = () => this.renderGameState(game);
        game.onSoldierSelected = (s) => this.renderSoldierInfo(s);
        game.onMessage = (msg) => this.showMessage(msg);
        this.renderGameState(game);
        this.renderSoldierInfo(null);
    },

    renderGameState(game) {
        const turnInfo = document.getElementById('turn-info');
        const actionBtns = document.querySelectorAll('.action-btn');
        if (game.phase === 'GAME_OVER') {
            turnInfo.textContent = 'Игра завершена';
            actionBtns.forEach(b => b.disabled = true); return;
        }
        turnInfo.textContent = `Ход ${game.turn} • ${game.phase === 'PLAYER' ? 'Ваш ход' : 'Ход врага'}`;

        actionBtns.forEach(b => {
            b.classList.toggle('active', b.dataset.action === game.actionMode);
            b.disabled = !game.selectedSoldier || game.phase !== 'PLAYER';
        });

        const s = game.selectedSoldier;
        const healBtn = document.getElementById('btn-action-heal');
        const binocBtn = document.getElementById('btn-action-binoc');
        const enterBtn = document.getElementById('btn-action-enter');
        const exitBtn = document.getElementById('btn-action-exit');

        healBtn.style.display = (s && s.classType === 'MEDIC') ? 'block' : 'none';
        binocBtn.style.display = (s && s.classType === 'SCOUT') ? 'block' : 'none';
        enterBtn.style.display = (s && !s.isVehicle) ? 'block' : 'none';
        exitBtn.style.display = (s && s.isVehicle && s.passengers.length > 0) ? 'block' : 'none';

        if (s) {
            if(healBtn.style.display !== 'none') healBtn.disabled = !s.hasMedicCharge;
            if(binocBtn.style.display !== 'none') binocBtn.disabled = s.binocularUses <= 0;
        }
        document.getElementById('btn-end-turn').disabled = game.phase !== 'PLAYER';
    },

    renderSoldierInfo(s) {
        const box = document.getElementById('soldier-info');
        if (!s) { box.innerHTML = '<div class="info-empty">Выберите юнита</div>'; return; }
        const isEnemy = window.currentGameInstance && s.team !== window.currentGameInstance.playerTeam;

        if (s.isVehicle) {
            box.innerHTML = `
                <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ВРАЖЕСКИЙ БТР' : 'ВАШ БТР'}</div>
                <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}</span></div>
                <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}</span></div>
                <div class="info-line"><span class="label">Пассажиры:</span><span class="value">${s.passengers.length}</span></div>
                <hr style="border-color:#333; margin:4px 0;">
                <div class="info-line"><span class="label">Шаги:</span><span class="value">${s.movePointsLeft}</span></div>
                <div class="info-line"><span class="label">Выстрелы:</span><span class="value">${s.shotsLeft} / 1</span></div>
            `;
            return;
        }

        const weapon = WEAPONS[s.weaponType];
        const cls = CLASSES[s.classType];
        const moraleBonus = (s.maxHp > s.baseMaxHp) ? ` (+${s.maxHp - s.baseMaxHp})` : '';

        box.innerHTML = `
            <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ПРОТИВНИК' : 'ВАШ СОЛДАТ'}</div>
            <div class="info-line"><span class="label">Класс:</span><span class="value" style="${s.classType==='COMMANDER'?'color:#ffd700;':''}">${cls.label}</span></div>
            <div class="info-line"><span class="label">Оружие:</span><span class="value">${weapon.name}</span></div>
            <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}${moraleBonus}</span></div>
            <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}${moraleBonus}</span></div>
            <hr style="border-color:#333; margin:4px 0;">
            <div class="info-line"><span class="label">Шаги:</span><span class="value">${s.movePointsLeft} / ${CONFIG.MOVE_POINTS}</span></div>
            <div class="info-line"><span class="label">Выстрелы:</span><span class="value">${s.shotsLeft} / ${CONFIG.SHOTS_PER_TURN}</span></div>
            ${s.classType === 'SCOUT' ? `<div class="info-line"><span class="label">Бинокль:</span><span class="value">${s.binocularUses} / ${CONFIG.BINOCULAR_USES}</span></div>` : ''}
        `;
    },

    showMessage(msg) {
        const consoleBox = document.getElementById('console-log');
        if (!consoleBox) return;
        const el = document.createElement('div');
        el.className = 'console-msg';
        el.textContent = `> ${msg}`;
        consoleBox.appendChild(el);
        setTimeout(() => { el.remove(); }, 3000);
    },

    showModal(title, text, buttons) {
        document.getElementById('modal-title').textContent = title;
        document.getElementById('modal-text').innerHTML = text; // Используем innerHTML для отзывов
        const btnContainer = document.getElementById('modal-buttons');
        btnContainer.innerHTML = '';
        buttons.forEach(b => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn ' + (b.class || '');
            btn.textContent = b.label;
            btn.onclick = () => { if (b.onClick) b.onClick(); this.hideModal(); };
            btnContainer.appendChild(btn);
        });
        document.getElementById('modal-overlay').classList.add('active');
    },

    hideModal() {
        document.getElementById('modal-overlay').classList.remove('active');
        this.modalResolver = null;
        const authForm = document.getElementById('auth-form');
        if (authForm) authForm.style.display = 'none';
        const modalButtons = document.getElementById('modal-buttons');
        if (modalButtons) modalButtons.style.display = 'flex';
    },

    showConfirm(title, text) {
        return new Promise((resolve) => {
            this.modalResolver = resolve;
            this.showModal(title, text, [
                { label: 'Да', class: 'modal-btn-danger', onClick: () => resolve(true) },
                { label: 'Отмена', class: 'secondary', onClick: () => resolve(false) }
            ]);
        });
    },

    showGameOver(win) {
        const overlay = document.getElementById('game-overlay');
        const title = document.getElementById('overlay-title');
        const desc = document.getElementById('overlay-desc');
        if (win) { title.textContent = 'ПОБЕДА'; title.style.color = '#9f9'; desc.textContent = 'Вражеская команда уничтожена.'; }
        else { title.textContent = 'ПОРАЖЕНИЕ'; title.style.color = '#f88'; desc.textContent = 'Ваша команда уничтожена.'; }
        overlay.classList.add('active');
    },

    showScreen(key) {
        Object.values(this.screens).forEach(s => {
            if (s) s.classList.remove('active');
        });
        if (this.screens[key]) this.screens[key].classList.add('active');
    }
};