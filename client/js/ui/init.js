// Инициализация интерфейса и базовые обработчики меню.

Object.assign(UI, {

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

        this._initAmbientEffects();
        this._bindSettingsEvents();
        this._bindMenuEvents();
        this._bindProfileEvents();
        this._bindCommunityEvents();
        this._bindChatEvents();
        this._bindDirectMessageEvents();
        this._bindFriendSearchEvents();
        this._bindEditorEvents();
        this._bindGameEvents();
        this._bindOverlayEvents();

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

    _initAmbientEffects() {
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
    },

    _bindSettingsEvents() {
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
    },

    _bindMenuEvents() {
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

        const btnCommunityBack = document.getElementById('btn-community-back');
        if(btnCommunityBack) btnCommunityBack.addEventListener('click', () => this.showScreen('menu'));
    }
});
