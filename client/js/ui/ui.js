const UI = {
    screens: {}, editor: null, currentMapName: null, currentPlayerTeam: null,
    currentMapData: null, distributeIndex: 0, distributeSoldiers: [], _msgTimer: null,
    currentDmUserId: null, currentDmUser: null,
    currentScreen: null, _profileReturnScreen: 'menu',
    onlineUsers: new Set(), onlineCount: 0, onlinePresenceReceived: false,
    currentProfileUserId: null, currentProfileOnline: false,
    _friendSearchRequestId: 0, _friendSearchTimer: null,
    currentTeamSize: null, communityMaps: [], communityMapFilter: 'ALL',
    selectedDistributeSoldier: null, modalResolver: null,
    selectedSetupMode: 'DM',
    selectedSetupSize: CONFIG.MAP_SIZES[0],
    selectedSetupTeam: CONFIG.TEAM_SIZES[0],
    selectedPlayMode: 'DM',

    escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    },

    _isMapSizeAvailable(size, team) {
        if (!size || !size.enabled) return false;
        return !size.minSoldiers || (team && team.soldiers >= size.minSoldiers);
    },

    _getMapSizeMeta(map) {
        return CONFIG.MAP_SIZES.find(s => s.w === map.width && s.h === map.height) || CONFIG.MAP_SIZES[0];
    },

    _getMapTeamSizeMeta(map) {
        let id = map.teamSize || (map.width >= 64 ? 'medium' : CONFIG.DEFAULT_TEAM_SIZE);
        let team = CONFIG.TEAM_SIZES.find(t => t.id === id) || null;
        if (map.width >= 64 && team && team.soldiers < 8) {
            team = CONFIG.TEAM_SIZES.find(t => t.soldiers >= 8) || team;
        }
        return team;
    },

    renderPlayModeSelection() {
        const dmBtn = document.getElementById('btn-play-mode-dm');
        const rttBtn = document.getElementById('btn-play-mode-rtt');
        const note = document.getElementById('play-mode-note');
        if (dmBtn) dmBtn.classList.toggle('active', this.selectedPlayMode === 'DM');
        if (rttBtn) rttBtn.classList.toggle('active', this.selectedPlayMode === 'RTT');
        if (note) {
            note.textContent = this.selectedPlayMode === 'RTT'
                ? 'Экспериментальный дезматч в реальном времени. Использует обычные карты DM.'
                : 'Обычный пошаговый дезматч.';
        }
    },

    _variantName(mask) {
        if (mask === 0) return 'Отдельный участок';
        if (mask === 5) return 'Прямая вертикальная';
        if (mask === 10) return 'Прямая горизонтальная';
        if (mask === 15) return 'Перекрёсток';
        const dirs = [];
        if (mask & 1) dirs.push('север');
        if (mask & 2) dirs.push('восток');
        if (mask & 4) dirs.push('юг');
        if (mask & 8) dirs.push('запад');
        return 'Соединения: ' + dirs.join(', ');
    },

    updateEditorVariantPanel() {
        const panel = document.getElementById('editor-manual-variants');
        const grid = document.getElementById('editor-manual-variant-grid');
        if (!panel || !grid || !this.editor) return;
        const tool = this.editor.currentTool;
        const isManualType = tool === 'ROAD' || tool === 'TRENCH';
        if (this.editor.autoTiling || !isManualType) {
            panel.style.display = 'none';
            return;
        }
        panel.style.display = 'block';
        const prefix = tool === 'ROAD' ? 'assets/tiles/road-auto-' : 'assets/tiles/trench-';
        const selected = this.editor.manualVariants[tool] ?? 0;
        grid.innerHTML = '';
        for (let mask = 0; mask < 16; mask++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'manual-variant-btn' + (mask === selected ? ' active' : '');
            btn.title = this._variantName(mask);
            btn.setAttribute('aria-label', `${tool === 'ROAD' ? 'Дорога' : 'Окоп'}: ${this._variantName(mask)}`);
            btn.innerHTML = `<img src="${prefix}${mask}.png" alt="${mask}">`;
            btn.onclick = () => {
                this.editor.manualVariants[tool] = mask;
                this.updateEditorVariantPanel();
            };
            grid.appendChild(btn);
        }
    },

    init(editor) {
        window.currentUI = this;
        this.editor = editor;
        this.editor.onToolChange = () => this.updateEditorVariantPanel();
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
            mouseX = (e.clientX / window.innerWidth - 0.5) * 20;
            mouseY = (e.clientY / window.innerHeight - 0.5) * 20;
        });
        function animateParallax() {
            bgX += (mouseX - bgX) * 0.05;
            bgY += (mouseY - bgY) * 0.05;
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

        // --- Звук кликов интерфейса ---
        const clickSoundSelector = 'button, .menu-btn, .action-btn, .tool-btn, .community-tab, .soldier-card, .map-item, .chat-msg strong, .friend-name, #dm-conversations .friend-item, #global-profile-btn';
        document.addEventListener('click', (e) => {
            const target = e.target && e.target.closest ? e.target.closest(clickSoundSelector) : null;
            if (!target || target.disabled) return;
            if (target.matches('.map-item') && target.querySelector('.map-actions') && !e.target.closest('.map-actions')) return;
            if (Assets.uiVolume <= 0) return;
            Assets.playUiSound('SOUND_UI_CLICK', 1);
        });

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

        const btnSkipTrack = document.getElementById('btn-skip-track');
        if(btnSkipTrack) btnSkipTrack.addEventListener('click', () => { Assets.stopMusic(); Assets.currentMenuMusic = Assets.playRandomMenuMusic(); });

        const btnCloseSettings = document.getElementById('btn-close-settings');
        if(btnCloseSettings) btnCloseSettings.addEventListener('click', () => this.showScreen('menu'));

        // --- Меню ---
        const btnNewGame = document.getElementById('btn-new-game');
        if(btnNewGame) btnNewGame.addEventListener('click', () => {
            this.selectedPlayMode = 'DM';
            this.renderPlayModeSelection();
            this.showScreen('maps');
            const mapsTitle = document.getElementById('maps-title');
            if(mapsTitle) mapsTitle.textContent = "Выбор карты для игры";
            this.renderMapList(true);
        });

        const btnEditor = document.getElementById('btn-editor');
        if(btnEditor) btnEditor.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnSettings = document.getElementById('btn-settings');
        if(btnSettings) btnSettings.addEventListener('click', () => this.showScreen('settings'));

        const btnCommunity = document.getElementById('btn-community');
        if(btnCommunity) btnCommunity.addEventListener('click', () => {
            if (!API.user) this.showAuthScreen();
            else { this.showScreen('community'); this.switchCommunityTab('chat'); }
        });

        // --- Профиль ---
        const globalProfileBtn = document.getElementById('global-profile-btn');
        if(globalProfileBtn) globalProfileBtn.addEventListener('click', () => this.showProfileScreen());

        const btnCommunityBack = document.getElementById('btn-community-back');
        if(btnCommunityBack) btnCommunityBack.addEventListener('click', () => this.showScreen('menu'));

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

        // --- Вкладки ---
        document.querySelectorAll('.community-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchCommunityTab(tab.dataset.tab));
        });

        // --- Чат ---
        const chatSendBtn = document.getElementById('chat-send-btn');
        if(chatSendBtn) {
            chatSendBtn.addEventListener('click', () => {
                const input = document.getElementById('chat-input');
                if (input && input.value.trim() && API.user) {
                    API.sendChatMessage(input.value.trim());
                    input.value = '';
                }
            });
        }

        const chatInput = document.getElementById('chat-input');
        if(chatInput) {
            chatInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    const btn = document.getElementById('chat-send-btn');
                    if(btn) btn.click();
                }
            });
        }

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

        // --- Редактор ---
        const btnEditorNew = document.getElementById('btn-editor-new');
        if(btnEditorNew) btnEditorNew.addEventListener('click', () => { this.showScreen('mapSetup'); this.renderMapSetup(); });

        const btnEditorEdit = document.getElementById('btn-editor-edit');
        if(btnEditorEdit) btnEditorEdit.addEventListener('click', () => {
            this.showScreen('maps');
            const mapsTitle = document.getElementById('maps-title');
            if(mapsTitle) mapsTitle.textContent = "Выбор карты для редактирования";
            this.renderMapList(false);
        });

        const btnEditorBack = document.getElementById('btn-editor-back');
        if(btnEditorBack) btnEditorBack.addEventListener('click', () => this.showScreen('menu'));

        const btnCancelMapSetup = document.getElementById('btn-cancel-map-setup');
        if(btnCancelMapSetup) btnCancelMapSetup.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnConfirmMapSetup = document.getElementById('btn-confirm-map-setup');
        if(btnConfirmMapSetup) btnConfirmMapSetup.addEventListener('click', () => {
            if (!this._isMapSizeAvailable(this.selectedSetupSize, this.selectedSetupTeam)) {
                this.showModal('Недоступный размер', 'Размер 64×64 доступен только для команд от 8 солдат и более.', [{ label: 'ОК' }]);
                return;
            }
            const name = prompt('Название новой карты:', 'Карта ' + (Storage.listMapNames().length + 1));
            if (!name || Storage.hasMap(name)) return;
            const map = new GameMap(this.selectedSetupSize.w, this.selectedSetupSize.h);
            map.mode = this.selectedSetupMode;
            map.teamSize = this.selectedSetupTeam.id;
            this.openEditor(map, name, this.selectedSetupMode, this.selectedSetupSize, this.selectedSetupTeam);
        });

        const btnCreateMap = document.getElementById('btn-create-map');
        if(btnCreateMap) btnCreateMap.addEventListener('click', () => { this.showScreen('mapSetup'); this.renderMapSetup(); });

        const btnBackToMenu = document.getElementById('btn-back-to-menu');
        if(btnBackToMenu) btnBackToMenu.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnSaveMap = document.getElementById('btn-save-map');
        if(btnSaveMap) btnSaveMap.addEventListener('click', () => {
            Storage.saveMap(this.editor.mapName, this.editor.map);
            this.showModal('Успех', 'Карта сохранена локально!', [{ label: 'ОК' }]);
        });

        const btnPublishMap = document.getElementById('btn-publish-map');
        if(btnPublishMap) btnPublishMap.addEventListener('click', () => {
            if (!API.user) return this.showAuthScreen();
            this.uploadMapToCommunity(this.editor.map);
        });

        const btnExportMap = document.getElementById('btn-export-map');
        if(btnExportMap) btnExportMap.addEventListener('click', () => { if (this.editor) Storage.exportMap(this.editor.map); });

        const fileInput = document.getElementById('import-map-file');
        const btnImportMap = document.getElementById('btn-import-map');
        if(btnImportMap && fileInput) {
            btnImportMap.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => {
                if (e.target.files.length > 0) {
                    Storage.importMap(e.target.files[0], (map) => this.openEditor(map, 'Импорт', 'DM', CONFIG.MAP_SIZES[0], CONFIG.TEAM_SIZES[0]));
                }
                fileInput.value = '';
            });
        }

        const btnExitEditor = document.getElementById('btn-exit-editor');
        if(btnExitEditor) btnExitEditor.addEventListener('click', () => this.showScreen('editorMenu'));

        const btnZoomIn = document.getElementById('btn-zoom-in');
        if(btnZoomIn) btnZoomIn.addEventListener('click', () => this.editor.zoomIn());
        const btnZoomOut = document.getElementById('btn-zoom-out');
        if(btnZoomOut) btnZoomOut.addEventListener('click', () => this.editor.zoomOut());
        const btnZoomReset = document.getElementById('btn-zoom-reset');
        if(btnZoomReset) btnZoomReset.addEventListener('click', () => this.editor.resetZoom());
        const autoTilingToggle = document.getElementById('editor-auto-tiling');
        if(autoTilingToggle) autoTilingToggle.addEventListener('change', () => {
            this.editor.autoTiling = autoTilingToggle.checked;
            this.updateEditorVariantPanel();
        });

        // --- Игра ---
        const btnPlayModeDm = document.getElementById('btn-play-mode-dm');
        if(btnPlayModeDm) btnPlayModeDm.addEventListener('click', () => {
            this.selectedPlayMode = 'DM';
            this.renderPlayModeSelection();
        });
        const btnPlayModeRtt = document.getElementById('btn-play-mode-rtt');
        if(btnPlayModeRtt) btnPlayModeRtt.addEventListener('click', () => {
            this.selectedPlayMode = 'RTT';
            this.renderPlayModeSelection();
        });

        const btnTeamLazar = document.getElementById('btn-team-lazar');
        if(btnTeamLazar) btnTeamLazar.addEventListener('click', () => this.startDistribute('LAZAR'));

        const btnTeamCerber = document.getElementById('btn-team-cerber');
        if(btnTeamCerber) btnTeamCerber.addEventListener('click', () => this.startDistribute('CERBER'));

        const btnBackFromTeam = document.getElementById('btn-back-from-team');
        if(btnBackFromTeam) btnBackFromTeam.addEventListener('click', () => this.showScreen('maps'));

        const btnFinishDistribute = document.getElementById('btn-finish-distribute');
        if(btnFinishDistribute) btnFinishDistribute.addEventListener('click', () => this.finishDistribute());

        const btnCancelDistribute = document.getElementById('btn-cancel-distribute');
        if(btnCancelDistribute) btnCancelDistribute.addEventListener('click', () => this.showScreen('menu'));

        const btnEndTurn = document.getElementById('btn-end-turn');
        if(btnEndTurn) btnEndTurn.addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.endPlayerTurn(); });

        const btnResetCamera = document.getElementById('btn-reset-camera');
        if(btnResetCamera) btnResetCamera.addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.resetCamera(); });

        const btnQuitGame = document.getElementById('btn-quit-game');
        if(btnQuitGame) btnQuitGame.addEventListener('click', async () => {
            if (await this.showConfirm('Сдаться?', 'Вы уверены, что хотите выйти в меню?')) {
                if (window.currentGameInstance) window.currentGameInstance.destroy();
                this.showScreen('menu');
            }
        });

        const btnOverlayMenu = document.getElementById('btn-overlay-menu');
        if(btnOverlayMenu) btnOverlayMenu.addEventListener('click', () => {
            const overlay = document.getElementById('game-overlay');
            if(overlay) overlay.classList.remove('active');
            if (window.currentGameInstance) window.currentGameInstance.destroy();
            this.showScreen('menu');
        });

        document.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.setActionMode(btn.dataset.action); });
        });

        const modalOverlay = document.getElementById('modal-overlay');
        if(modalOverlay) {
            modalOverlay.addEventListener('click', (e) => {
                if (e.target.id === 'modal-overlay' && this.modalResolver) {
                    this.modalResolver(false);
                    this.hideModal();
                }
            });
        }

        this._buildTools();
        this.updateEditorVariantPanel();
        this.renderPlayModeSelection();
        this.updateProfileWidget();

        // ИСПРАВЛЕНО: Передача времени и аватара в appendChatMessage
        if (typeof API !== 'undefined' && API.connectChat) {
            API.connectChat((data) => {
                if (data.type === 'history') {
                    const chatBox = document.getElementById('chat-messages');
                    if (chatBox) {
                        chatBox.innerHTML = '';
                        data.messages.forEach(msg => this.appendChatMessage(msg.nickname, msg.message, msg.created_at, msg.avatar));
                    }
                } else if (data.type === 'chat') {
                    this.appendChatMessage(data.nickname, data.message, data.timestamp, data.avatar);
                } else if (data.type === 'dm') {
                    this.handleIncomingDirectMessage(data.message);
                } else if (data.type === 'presence') {
                    this.updateOnlinePresence(data.users || [], data.count);
                }
            });
        }
    },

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
                        if (!n || !p) return alert('Заполните все поля');
                        try {
                            await API.login(n, p);
                            this.hideModal();
                            this.updateProfileWidget();
                            this.showScreen('community');
                            this.switchCommunityTab('chat');
                        } catch (e) { alert(e.message); }
                    };
                }
            };
        }

        const btnRegister = document.getElementById('btn-auth-register');
        if(btnRegister) {
            btnRegister.onclick = () => {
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
                        if (!n || !p) return alert('Заполните все поля');
                        try {
                            await API.register(n, p);
                            this.hideModal();
                            this.updateProfileWidget();
                            this.showScreen('community');
                            this.switchCommunityTab('chat');
                        } catch (e) { alert(e.message); }
                    };
                }
            };
        }

        const authCancel = document.getElementById('auth-cancel');
        if(authCancel) {
            authCancel.onclick = () => {
                this.hideModal();
                if(form) form.style.display = 'none';
                if(btnContainer) btnContainer.style.display = 'flex';
            };
        }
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

    switchCommunityTab(tabName) {
        document.querySelectorAll('.community-tab').forEach(t => t.classList.remove('active'));
        const tabBtn = document.querySelector(`.community-tab[data-tab="${tabName}"]`);
        if (tabBtn) tabBtn.classList.add('active');
        document.querySelectorAll('.community-tab-content').forEach(c => c.classList.remove('active'));
        const content = document.getElementById(`community-tab-${tabName}`);
        if (content) content.classList.add('active');
        if (tabName === 'friends') {
            this.loadFriends();
            const input = document.getElementById('friend-search-input');
            this.loadPlayersList(input ? input.value.trim() : '');
        }
        if (tabName === 'maps') this.loadCommunityMaps();
        if (tabName === 'messages') this.loadConversations();
    },

    // ИСПРАВЛЕНО: Рендеринг аватара и времени (принимает 4 аргумента)
    appendChatMessage(nickname, message, time, avatar) {
        const chatBox = document.getElementById('chat-messages');
        if (!chatBox) return;
        const el = document.createElement('div');
        el.className = 'chat-msg';

        // Формируем URL аватарки
        // ИСПРАВЛЕНО: Используем def-av.png
        const avatarUrl = (avatar && avatar !== 'default.png')
            ? `http://${window.location.hostname}:3000/uploads/${avatar}`
            : 'assets/def-av.png';

        // Форматируем время
        const timeStr = time ? new Date(time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : '';

        el.innerHTML = `
            <img src="${avatarUrl}" alt="avatar">
            <div class="msg-content">
                <strong onclick="window.currentUI.showUserProfileByName('${nickname}')">${nickname}</strong>: ${message}
                <span class="msg-time">${timeStr}</span>
            </div>
        `;
        chatBox.appendChild(el);
        chatBox.scrollTop = chatBox.scrollHeight;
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
            alert('Не удалось открыть профиль: ' + e.message);
        }
    },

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
            alert('Заявка отправлена!');
        } catch (e) { alert(e.message); }
    },

    async acceptFriendRequest(friendId) {
        try {
            await API.acceptFriend(friendId);
            await this.loadFriends();
            this.loadConversations();
        } catch (e) { alert(e.message); }
    },

    async rejectFriendRequest(friendId) {
        try {
            await API.rejectFriend(friendId);
            await this.loadFriends();
        } catch (e) { alert(e.message); }
    },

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
            alert('Ошибка открытия диалога: ' + e.message);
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
            alert('Ошибка отправки сообщения: ' + e.message);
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

    async loadCommunityMaps() {
        const list = document.getElementById('community-maps-list');
        if(!list) return;
        list.innerHTML = 'Загрузка...';
        const filterBox = document.getElementById('community-map-filters');
        if(filterBox) filterBox.innerHTML = '';
        try {
            const maps = await API.getCommunityMaps();
            this.communityMaps = maps;
            this.renderCommunityMapFilters();
            this.renderCommunityMaps();
        } catch (e) {
            list.innerHTML = `<div style="color:#f44">Ошибка: ${this.escapeHtml(e.message)}</div>`;
        }
    },

    _getModeLabel(modeId) {
        const mode = CONFIG.GAME_MODES.find(m => m.id === modeId);
        return mode ? mode.label : (modeId || CONFIG.DEFAULT_MODE);
    },

    renderCommunityMapFilters() {
        const box = document.getElementById('community-map-filters');
        if (!box) return;
        if (!this.communityMaps.length) { box.innerHTML = ''; return; }
        const counts = {};
        this.communityMaps.forEach(m => {
            const id = m.mode || CONFIG.DEFAULT_MODE;
            counts[id] = (counts[id] || 0) + 1;
        });
        const options = [{ id: 'ALL', label: 'Все режимы', count: this.communityMaps.length }];
        CONFIG.GAME_MODES.forEach(mode => options.push({ id: mode.id, label: mode.label, count: counts[mode.id] || 0 }));
        Object.keys(counts).forEach(id => {
            if (!CONFIG.GAME_MODES.some(mode => mode.id === id)) options.push({ id, label: id, count: counts[id] });
        });
        if (!options.some(opt => opt.id === this.communityMapFilter)) this.communityMapFilter = 'ALL';

        box.innerHTML = '';
        options.forEach(opt => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'menu-btn secondary' + (this.communityMapFilter === opt.id ? ' active' : '');
            btn.style.cssText = 'width:auto; padding:5px 10px; font-size:12px;';
            btn.textContent = `${opt.label} (${opt.count})`;
            btn.onclick = () => {
                this.communityMapFilter = opt.id;
                this.renderCommunityMapFilters();
                this.renderCommunityMaps();
            };
            box.appendChild(btn);
        });
    },

    renderCommunityMaps() {
        const list = document.getElementById('community-maps-list');
        if (!list) return;
        if (!this.communityMaps.length) {
            list.innerHTML = '<div style="color:#666; padding:20px;">Карт пока нет</div>';
            return;
        }
        const maps = this.communityMaps.filter(m =>
            this.communityMapFilter === 'ALL' || (m.mode || CONFIG.DEFAULT_MODE) === this.communityMapFilter
        );
        if (!maps.length) {
            list.innerHTML = '<div style="color:#666; padding:20px;">Карт в выбранном режиме нет</div>';
            return;
        }
        list.innerHTML = '';
        maps.forEach(m => {
            const modeId = m.mode || CONFIG.DEFAULT_MODE;
            const sizeLabel = (m.width && m.height) ? `${m.width}×${m.height}` : null;
            const teamMeta = this._getMapTeamSizeMeta(m);
            const roleSummary = teamMeta
                ? Object.entries(teamMeta.roles || {}).map(([role, count]) => `${CLASSES[role] ? CLASSES[role].label : role} ×${count}`).join(', ')
                : '';
            const weaponSummary = teamMeta && teamMeta.weapons
                ? Object.entries(teamMeta.weapons).map(([weapon, count]) => `${WEAPONS[weapon] ? WEAPONS[weapon].name : weapon} ×${count}`).join(', ')
                : '';
            const tags = [
                `<span class="map-tag map-tag--mode">${this.escapeHtml(this._getModeLabel(modeId))}</span>`,
                sizeLabel ? `<span class="map-tag">${this.escapeHtml(sizeLabel)}</span>` : '',
                teamMeta ? `<span class="map-tag">${this.escapeHtml(teamMeta.label)}</span>` : ''
            ].join('');
            const conditions = [
                roleSummary ? `Роли: ${this.escapeHtml(roleSummary)}` : '',
                weaponSummary ? `Снаряжение: ${this.escapeHtml(weaponSummary)}` : ''
            ].filter(Boolean).join('<br>');

            const el = document.createElement('div');
            el.className = 'map-card';
            el.innerHTML = `
                <div style="font-weight:bold; color:#9f9; font-size:16px;">${this.escapeHtml(m.name)}</div>
                <div style="font-size:12px; color:#aaa; margin: 5px 0;">Автор: ${this.escapeHtml(m.author)} | Рейтинг: ${m.avg_rating ? m.avg_rating.toFixed(1) : 'Нет'}★</div>
                <div class="map-tags">${tags}</div>
                ${conditions ? `<div class="map-conditions">${conditions}</div>` : ''}
                ${m.description ? `<div style="font-size:13px; color:#ccc; margin: 8px 0; line-height:1.4; white-space:pre-wrap;">${this.escapeHtml(m.description)}</div>` : ''}
                <button class="menu-btn secondary" style="margin-top:5px; font-size:12px; padding: 4px 10px;" onclick="window.currentUI.downloadCommunityMap(${m.id})">Скачать и играть</button>
                <button class="menu-btn secondary review-btn" onclick="window.currentUI.showMapReviews(${m.id})">Отзывы</button>
            `;
            list.appendChild(el);
        });
    },

    async downloadCommunityMap(mapId) {
        try {
            const mapData = await API.getMapDetails(mapId);
            const blob = new Blob([JSON.stringify(mapData.data)], {type: 'application/json'});
            Storage.importMap(blob, (map) => {
                this.currentMapName = mapData.name;
                this.currentMapData = map;
                this.renderPlayModeSelection();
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
            const btnSubmit = document.getElementById('btn-submit-review');
            if(btnSubmit) {
                btnSubmit.onclick = async () => {
                    const ratingEl = document.getElementById('review-rating');
                    const commentEl = document.getElementById('review-comment');
                    const rating = ratingEl ? parseInt(ratingEl.value) : 5;
                    const comment = commentEl ? commentEl.value.trim() : '';
                    try {
                        await API.reviewMap(mapId, rating, comment);
                        this.hideModal();
                        this.loadCommunityMaps();
                    } catch (e) { alert(e.message); }
                };
            }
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

    renderMapSetup() {
        if (!this._isMapSizeAvailable(this.selectedSetupSize, this.selectedSetupTeam)) {
            this.selectedSetupSize = CONFIG.MAP_SIZES.find(s => s.w === CONFIG.DEFAULT_MAP_SIZE && s.h === CONFIG.DEFAULT_MAP_SIZE) || CONFIG.MAP_SIZES[0];
        }
        const modeBox = document.getElementById('mode-select');
        if(modeBox) {
            modeBox.innerHTML = '';
            CONFIG.GAME_MODES.forEach(mode => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn' + (mode.id === this.selectedSetupMode ? ' active' : '') + (mode.enabled ? '' : ' disabled');
                btn.textContent = mode.label;
                if (mode.enabled) btn.onclick = () => { this.selectedSetupMode = mode.id; this.renderMapSetup(); };
                else btn.disabled = true;
                modeBox.appendChild(btn);
            });
        }
        const sizeBox = document.getElementById('size-select');
        if(sizeBox) {
            sizeBox.innerHTML = '';
            CONFIG.MAP_SIZES.forEach(size => {
                const available = this._isMapSizeAvailable(size, this.selectedSetupTeam);
                const btn = document.createElement('button');
                btn.className = 'menu-btn' + (size.w === this.selectedSetupSize.w ? ' active' : '') + (available ? '' : ' disabled');
                btn.textContent = size.label;
                if (available) btn.onclick = () => { this.selectedSetupSize = size; this.renderMapSetup(); };
                else btn.disabled = true;
                if (!available && size.minSoldiers) btn.title = `Доступно для команд от ${size.minSoldiers} солдат`;
                sizeBox.appendChild(btn);
            });
        }
        const teamBox = document.getElementById('team-select');
        if(teamBox) {
            teamBox.innerHTML = '';
            CONFIG.TEAM_SIZES.forEach(team => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn' + (team.id === this.selectedSetupTeam.id ? ' active' : '') + (team.enabled ? '' : ' disabled');
                btn.textContent = team.label;
                if (team.enabled) btn.onclick = () => {
                    this.selectedSetupTeam = team;
                    if (!this._isMapSizeAvailable(this.selectedSetupSize, team)) {
                        this.selectedSetupSize = CONFIG.MAP_SIZES.find(s => s.w === CONFIG.DEFAULT_MAP_SIZE && s.h === CONFIG.DEFAULT_MAP_SIZE) || CONFIG.MAP_SIZES[0];
                    }
                    this.renderMapSetup();
                };
                else btn.disabled = true;
                teamBox.appendChild(btn);
            });
        }
    },

    _buildTools() {
        const list = document.getElementById('tool-list');
        if (!list) return;
        list.innerHTML = '';
        const baseTiles = ['GRASS', 'FOREST', 'HOUSE', 'WATER', 'ROAD', 'TRENCH'];
        baseTiles.forEach(type => {
            const def = TILE_TYPES[type];
            const btn = this._createToolButton(type, def.label, def.color);
            list.appendChild(btn);
        });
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
            ['COMMANDER', 'SCOUT', 'ASSAULT', 'MEDIC', 'BUILDER'].forEach(role => {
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
        if(!list) return;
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
                    this.renderPlayModeSelection();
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
        const resolvedMode = CONFIG.GAME_MODES.some(m => m.id === map.mode) ? map.mode : (mode || CONFIG.DEFAULT_MODE);
        const resolvedSize = this._getMapSizeMeta(map) || size || CONFIG.MAP_SIZES[0];
        const resolvedTeamSize = CONFIG.TEAM_SIZES.find(t => t.id === map.teamSize) || teamSize || CONFIG.TEAM_SIZES[0];
        this.showScreen('editor');
        this.editor.setMap(map, name, resolvedMode, resolvedSize, resolvedTeamSize);
        document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
        const gb = document.querySelector('#tool-list .tool-btn[data-type="GRASS"]'); if(gb) gb.classList.add('active');
        this.editor.setTool(DEFAULT_TILE);
    },

    startDistribute(team) {
        this.currentPlayerTeam = team;
        const enemyTeam = team === 'LAZAR' ? 'CERBER' : 'LAZAR';
        // Карта сообщества не сохраняется в localStorage — используем уже загруженные данные
        if (!this.currentMapData) this.currentMapData = Storage.loadMap(this.currentMapName);
        if (!this.currentMapData) {
            this.showModal('Ошибка', 'Не удалось загрузить карту для игры.', [{ label: 'ОК' }]);
            return;
        }
        const teamSize = CONFIG.TEAM_SIZES.find(t => t.id === this.currentMapData.teamSize)
            || this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        this.currentTeamSize = teamSize;
        this.distributeSoldiers = this.currentMapData.soldiers.filter(s => s.team === team && !s.isVehicle && !s.isTower);
        this.selectedDistributeSoldier = null;
        this.distributeSoldiers.forEach(s => {
            s.weaponType = 'AK74';
            s.classType = 'ASSAULT';
        });
        const enemies = this.currentMapData.soldiers.filter(s => s.team === enemyTeam && !s.isVehicle && !s.isTower);
        const classes = Object.keys(CLASSES).filter(c => c !== 'COMMANDER');
        const limitedLeft = { ...(teamSize.weapons || {}) };
        enemies.forEach(e => {
            e.applyClass(classes[Math.floor(Math.random() * classes.length)]);
            const pool = ['AK74', 'MP5'];
            if ((limitedLeft.MOSIN || 0) > 0) pool.push('MOSIN');
            if ((limitedLeft.RPG7 || 0) > 0) pool.push('RPG7');
            const chosen = pool[Math.floor(Math.random() * pool.length)];
            if (limitedLeft[chosen] !== undefined) limitedLeft[chosen]--;
            e.applyWeapon(chosen);
        });
        this.showScreen('distribute');
        this.renderDistributeUI();
    },

    renderDistributeUI() {
        const body = document.getElementById('distribute-body');
        if(!body) return;
        body.innerHTML = '';
        const controls = document.getElementById('distribute-controls');
        if(controls) controls.classList.remove('visible');
        const teamSize = this.currentTeamSize || this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const limits = teamSize.roles || {};
        const weaponLimits = teamSize.weapons || {};
        this.distributeSoldiers.forEach((s, index) => {
            const card = document.createElement('div');
            card.className = 'soldier-card' + (this.selectedDistributeSoldier === s ? ' active' : '');
            const isReady = s.classType && s.weaponType;
            const soldierSprite = (s.team === 'CERBER')
                ? 'assets/soldiers/cerber-s.png'
                : 'assets/soldiers/lazar-s.png';
            card.innerHTML = `
                <img src="${soldierSprite}" alt="Soldier">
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
            if(controls) controls.classList.add('visible');
            const s = this.selectedDistributeSoldier;
            const titleEl = document.getElementById('distribute-controls-title');
            if(titleEl) titleEl.textContent = `Настройка: Солдат ${this.distributeSoldiers.indexOf(s) + 1}`;

            const classRow = document.getElementById('class-select-row');
            if(classRow) {
                classRow.innerHTML = '';
                Object.entries(CLASSES).forEach(([key, val]) => {
                    const limit = limits[key] || 0;
                    if (limit === 0) return;
                    const btn = document.createElement('button');
                    btn.className = 'menu-btn class-btn' + (s.classType === key ? ' active' : '');
                    btn.textContent = `${val.label} (${this.distributeSoldiers.filter(sold => sold.classType === key).length}/${limit})`;
                    const currentCount = this.distributeSoldiers.filter(sold => sold.classType === key).length;
                    if (key !== s.classType && currentCount >= limit) {
                        btn.classList.add('disabled');
                    }
                    btn.onclick = () => {
                        if (key !== s.classType && currentCount >= limit) return;
                        s.applyClass(key);
                        this.renderDistributeUI();
                    };
                    classRow.appendChild(btn);
                });
            }

            const weaponRow = document.getElementById('weapon-select-row');
            if(weaponRow) {
                weaponRow.innerHTML = '';
                Object.entries(WEAPONS).forEach(([key, val]) => {
                    const limit = weaponLimits[key];
                    const isUnlimited = limit === undefined;
                    const currentCount = this.distributeSoldiers.filter(sold => sold.weaponType === key).length;
                    const unavailable = !isUnlimited && key !== s.weaponType && currentCount >= limit;
                    const btn = document.createElement('button');
                    btn.className = 'menu-btn weapon-btn' + (s.weaponType === key ? ' active' : '') + (unavailable ? ' disabled' : '');
                    btn.textContent = val.name + (isUnlimited ? '' : ` (${currentCount}/${limit})`);
                    btn.onclick = () => {
                        if (!isUnlimited && key !== s.weaponType && currentCount >= limit) return;
                        s.applyWeapon(key);
                        this.renderDistributeUI();
                    };
                    weaponRow.appendChild(btn);
                });
            }
        }
        const allReady = this.distributeSoldiers.every(s => s.classType && s.weaponType);
        const btnFinish = document.getElementById('btn-finish-distribute');
        if(btnFinish) btnFinish.style.display = allReady ? 'block' : 'none';
    },

    finishDistribute() {
        this.showScreen('game');
        const teamSize = this.currentTeamSize || this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const game = new Game(document.getElementById('game-canvas'), this.currentMapData, this.currentPlayerTeam, teamSize, this.selectedPlayMode);
        window.currentGameInstance = game;
        game.onStateChange = () => this.renderGameState(game);
        game.onSoldierSelected = (s) => this.renderSoldierInfo(s);
        game.onMessage = (msg) => this.showMessage(msg);
        this.renderGameState(game);
        this.renderSoldierInfo(null);
        game.render();
        if (game.isRtt) this.showMessage('RTT: экспериментальный режим');
    },

    renderGameState(game) {
        const turnInfo = document.getElementById('turn-info');
        const actionBtns = document.querySelectorAll('.action-btn');
        const actionsTitle = document.getElementById('game-actions-title');
        const actionContainer = document.getElementById('action-buttons');
        const btnEndTurn = document.getElementById('btn-end-turn');
        const rttHint = document.getElementById('rtt-hint');

        if (game.isRtt) {
            if (actionsTitle) actionsTitle.style.display = 'none';
            if (actionContainer) actionContainer.style.display = 'none';
            if (btnEndTurn) btnEndTurn.style.display = 'none';
            if (rttHint) rttHint.style.display = 'block';
            if (turnInfo) {
                turnInfo.style.color = '#9f9';
                if (game.phase === 'GAME_OVER') turnInfo.textContent = 'RTT • игра завершена';
                else {
                    const selected = game.selectedUnits ? game.selectedUnits.length : 0;
                    turnInfo.textContent = `RTT • экспериментальный режим${selected ? ` • выбрано: ${selected}` : ''}`;
                }
            }
            actionBtns.forEach(b => b.disabled = true);
            return;
        }

        // Обычный пошаговый режим: возвращаем элементы интерфейса
        if (actionsTitle) actionsTitle.style.display = '';
        if (actionContainer) actionContainer.style.display = '';
        if (btnEndTurn) btnEndTurn.style.display = '';
        if (rttHint) rttHint.style.display = 'none';
        if (turnInfo) turnInfo.style.color = '';

        if (game.phase === 'GAME_OVER') {
            if(turnInfo) turnInfo.textContent = 'Игра завершена';
            actionBtns.forEach(b => b.disabled = true); return;
        }
        if(turnInfo) turnInfo.textContent = `Ход ${game.turn} • ${game.phase === 'PLAYER' ? 'Ваш ход' : 'Ход врага'}`;
        actionBtns.forEach(b => {
            b.classList.toggle('active', b.dataset.action === game.actionMode);
            b.disabled = !game.selectedSoldier || game.phase !== 'PLAYER';
        });
        const s = game.selectedSoldier;
        const healBtn = document.getElementById('btn-action-heal');
        const binocBtn = document.getElementById('btn-action-binoc');
        const digBtn = document.getElementById('btn-action-dig');
        const towerBtn = document.getElementById('btn-action-tower');
        const enterBtn = document.getElementById('btn-action-enter');
        const exitBtn = document.getElementById('btn-action-exit');

        if(healBtn) healBtn.style.display = (s && s.classType === 'MEDIC') ? 'block' : 'none';
        if(binocBtn) binocBtn.style.display = (s && s.classType === 'SCOUT') ? 'block' : 'none';
        if(digBtn) digBtn.style.display = (s && s.classType === 'BUILDER') ? 'block' : 'none';
        if(towerBtn) towerBtn.style.display = (s && s.classType === 'BUILDER') ? 'block' : 'none';
        if(enterBtn) enterBtn.style.display = (s && !s.isVehicle) ? 'block' : 'none';
        if(exitBtn) exitBtn.style.display = (s && s.isVehicle && s.passengers.length > 0) ? 'block' : 'none';

        if (s) {
            if(healBtn && healBtn.style.display !== 'none') healBtn.disabled = !s.hasMedicCharge;
            if(binocBtn && binocBtn.style.display !== 'none') binocBtn.disabled = s.binocularUses <= 0;
            if(digBtn && digBtn.style.display !== 'none') digBtn.disabled = game.phase !== 'PLAYER' || s.movePointsLeft < 3;
            if(towerBtn && towerBtn.style.display !== 'none') towerBtn.disabled = game.phase !== 'PLAYER';
        }
        if(btnEndTurn) btnEndTurn.disabled = game.phase !== 'PLAYER';
    },

    renderSoldierInfo(s) {
        const box = document.getElementById('soldier-info');
        if (!box) return;
        if (!s) { box.innerHTML = '<div class="info-empty">Выберите юнита</div>'; return; }
        const isEnemy = window.currentGameInstance && s.team !== window.currentGameInstance.playerTeam;
        const rtt = !!(window.currentGameInstance && window.currentGameInstance.isRtt);
        if (s.isTower) {
            box.innerHTML = `
                <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ВРАЖЕСКАЯ ВЫШКА' : 'ВАША ВЫШКА'}</div>
                <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}</span></div>
                <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}</span></div>
                <div class="info-line"><span class="label">Обзор:</span><span class="value">${s.visibility} клеток</span></div>
            `;
            return;
        }
        if (s.isVehicle) {
            box.innerHTML = `
                <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ВРАЖЕСКИЙ БТР' : 'ВАШ БТР'}</div>
                <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}</span></div>
                <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}</span></div>
                <div class="info-line"><span class="label">Пассажиры:</span><span class="value">${s.passengers.length}</span></div>
                <hr style="border-color:#333; margin:4px 0;">
                ${rtt
                    ? `<div class="info-line"><span class="label">Режим:</span><span class="value">RTT (реальное время)</span></div>`
                    : `<div class="info-line"><span class="label">Шаги:</span><span class="value">${s.movePointsLeft}</span></div>
                       <div class="info-line"><span class="label">Выстрелы:</span><span class="value">${s.shotsLeft} / 1</span></div>`}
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
            ${rtt
                ? `<div class="info-line"><span class="label">Режим:</span><span class="value">RTT (реальное время)</span></div>`
                : `<div class="info-line"><span class="label">Шаги:</span><span class="value">${s.movePointsLeft} / ${CONFIG.MOVE_POINTS}</span></div>
                   <div class="info-line"><span class="label">Выстрелы:</span><span class="value">${s.shotsLeft} / ${CONFIG.SHOTS_PER_TURN}</span></div>`}
            ${s.classType === 'SCOUT' ? `<div class="info-line"><span class="label">Бинокль:</span><span class="value">${s.binocularUses} / ${CONFIG.BINOCULAR_USES}</span></div>` : ''}
            ${s.inTrench ? `<div class="info-line"><span class="label">Укрытие:</span><span class="value">Окоп (+2 HP, +2 броня)</span></div>` : ''}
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
        const modalTitle = document.getElementById('modal-title');
        const modalText = document.getElementById('modal-text');
        const btnContainer = document.getElementById('modal-buttons');
        const modalOverlay = document.getElementById('modal-overlay');

        if(modalTitle) modalTitle.textContent = title;
        if(modalText) modalText.innerHTML = text;
        if(btnContainer) btnContainer.innerHTML = '';

        if(btnContainer && buttons) {
            buttons.forEach(b => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn ' + (b.class || '');
                btn.textContent = b.label;
                btn.onclick = () => { if (b.onClick) b.onClick(); this.hideModal(); };
                btnContainer.appendChild(btn);
            });
        }
        if(modalOverlay) modalOverlay.classList.add('active');
    },

    hideModal() {
        const modalOverlay = document.getElementById('modal-overlay');
        if(modalOverlay) modalOverlay.classList.remove('active');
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
        if(overlay && title && desc) {
            if (win) { title.textContent = 'ПОБЕДА'; title.style.color = '#9f9'; desc.textContent = 'Вражеская команда уничтожена.'; }
            else { title.textContent = 'ПОРАЖЕНИЕ'; title.style.color = '#f88'; desc.textContent = 'Ваша команда уничтожена.'; }
            overlay.classList.add('active');
        }
    },

    showScreen(key) {
        Object.values(this.screens).forEach(s => {
            if (s) s.classList.remove('active');
        });
        if (this.screens[key]) this.screens[key].classList.add('active');
        this.currentScreen = key;
    }
};
