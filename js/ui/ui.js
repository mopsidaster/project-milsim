const UI = {
    screens: {}, editor: null, currentMapName: null, currentPlayerTeam: null,
    currentMapData: null, distributeIndex: 0, distributeSoldiers: [], _msgTimer: null,
    selectedDistributeSoldier: null, rpgAssigned: false, modalResolver: null,

    init(editor) {
        window.currentUI = this;
        this.editor = editor;
        this.screens = {
            menu:       document.getElementById('screen-menu'),
            settings:   document.getElementById('screen-settings'),
            maps:       document.getElementById('screen-maps'),
            editor:     document.getElementById('screen-editor'),
            teamSelect: document.getElementById('screen-team-select'),
            distribute: document.getElementById('screen-distribute'),
            game:       document.getElementById('screen-game')
        };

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

        // Загрузка сохраненных значений
        volMusic.value = Assets.musicVolume;
        volSfx.value = Assets.sfxVolume;
        volUi.value = Assets.uiVolume;

        volMusicVal.textContent = Math.round(Assets.musicVolume * 100) + '%';
        volSfxVal.textContent = Math.round(Assets.sfxVolume * 100) + '%';
        volUiVal.textContent = Math.round(Assets.uiVolume * 100) + '%';

        volMusic.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            Assets.setMusicVolume(val);
            volMusicVal.textContent = Math.round(val * 100) + '%';
        });

        volSfx.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            Assets.setSfxVolume(val);
            volSfxVal.textContent = Math.round(val * 100) + '%';
        });

        volUi.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            Assets.setUiVolume(val);
            volUiVal.textContent = Math.round(val * 100) + '%';
        });

        document.getElementById('btn-skip-track').addEventListener('click', () => {
            if (Assets.currentMenuMusic) Assets.stopMusic();
            Assets.currentMenuMusic = Assets.playRandomMenuMusic();
        });

        document.getElementById('btn-close-settings').addEventListener('click', () => {
            this.showScreen('menu');
            if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
        });

        // --- Меню ---
        document.getElementById('btn-new-game').addEventListener('click', () => {
            this.showScreen('maps');
            this.renderMapList(true);
        });

        document.getElementById('btn-editor').addEventListener('click', () => {
            this.showScreen('maps');
            this.renderMapList(false);
        });

        document.getElementById('btn-settings').addEventListener('click', () => this.showScreen('settings'));

        // --- Карты ---
        document.getElementById('btn-create-map').addEventListener('click', () => {
            const name = prompt('Название новой карты:', 'Карта ' + (Storage.listMapNames().length + 1));
            if (!name || Storage.hasMap(name)) return;
            this.openEditor(new GameMap(), name);
        });

        document.getElementById('btn-back-to-menu').addEventListener('click', () => {
            this.showScreen('menu');
            if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
        });

        // --- Редактор ---
        document.getElementById('btn-save-map').addEventListener('click', () => {
            Storage.saveMap(this.editor.mapName, this.editor.map);
            this.showModal('Успех', 'Карта успешно сохранена!', [{ label: 'ОК', class: 'primary' }]);
        });

        document.getElementById('btn-exit-editor').addEventListener('click', () => {
            this.showScreen('menu');
            if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
        });

        // --- Выбор команды ---
        document.getElementById('btn-team-lazar').addEventListener('click', () => this.startDistribute('LAZAR'));
        document.getElementById('btn-team-cerber').addEventListener('click', () => this.startDistribute('CERBER'));
        document.getElementById('btn-back-from-team').addEventListener('click', () => {
            this.showScreen('maps');
            if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
        });

        // --- Распределение ---
        document.getElementById('btn-finish-distribute').addEventListener('click', () => this.finishDistribute());
        document.getElementById('btn-cancel-distribute').addEventListener('click', () => {
            this.showScreen('menu');
            if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
        });

        // --- Игра ---
        document.getElementById('btn-end-turn').addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.endPlayerTurn(); });
        document.getElementById('btn-reset-camera').addEventListener('click', () => { if (window.currentGameInstance) window.currentGameInstance.resetCamera(); });

        document.getElementById('btn-quit-game').addEventListener('click', async () => {
            const confirmed = await this.showConfirm('Сдаться?', 'Вы уверены, что хотите выйти в меню? Прогресс матча будет потерян.');
            if (confirmed) {
                if (window.currentGameInstance) window.currentGameInstance.destroy();
                this.showScreen('menu');
                if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                    Assets.currentMenuMusic = Assets.playRandomMenuMusic();
                }
            }
        });

        document.getElementById('btn-overlay-menu').addEventListener('click', () => {
            document.getElementById('game-overlay').classList.remove('active');
            if (window.currentGameInstance) window.currentGameInstance.destroy();
            this.showScreen('menu');
            if (!Assets.currentMenuMusic && Assets.musicTracks.length > 0) {
                Assets.currentMenuMusic = Assets.playRandomMenuMusic();
            }
        });

        document.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (window.currentGameInstance) window.currentGameInstance.setActionMode(btn.dataset.action);
            });
        });

        // --- Модальное окно ---
        document.getElementById('modal-overlay').addEventListener('click', (e) => {
            if (e.target.id === 'modal-overlay' && this.modalResolver) {
                this.modalResolver(false);
                this.hideModal();
            }
        });

        this._buildTools();
    },

    _buildTools() {
        const list = document.getElementById('tool-list');
        if (!list) return;
        list.innerHTML = '';

        Object.entries(TILE_TYPES).forEach(([type, def]) => {
            const btn = document.createElement('button');
            btn.className = 'tool-btn' + (type === DEFAULT_TILE ? ' active' : '');
            btn.dataset.type = type;
            btn.innerHTML = `<span class="swatch" style="background:${def.color}"></span>${def.label}`;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                if (!this.editor) return;
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.editor.setTool(type);
            });
            list.appendChild(btn);
        });

        const hr = document.createElement('hr');
        list.appendChild(hr);
        const label = document.createElement('div');
        label.style.cssText = 'font-size:12px;text-align:center;color:#888;margin:6px 0;';
        label.textContent = 'Юниты';
        list.appendChild(label);

        ['LAZAR', 'CERBER'].forEach(team => {
            const btn = document.createElement('button');
            btn.className = 'tool-btn';
            btn.dataset.type = 'SOLDIER_' + team;
            btn.textContent = `Солдат ${TEAMS[team].name}`;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                if (!this.editor) return;
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.editor.setTool('SOLDIER_' + team);
            });
            list.appendChild(btn);

            const btnBtr = document.createElement('button');
            btnBtr.className = 'tool-btn';
            btnBtr.dataset.type = 'SOLDIER_' + team + '_BTR';
            btnBtr.textContent = `БТР ${TEAMS[team].name}`;
            btnBtr.addEventListener('click', (e) => {
                e.preventDefault();
                if (!this.editor) return;
                document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
                btnBtr.classList.add('active');
                this.editor.setTool('SOLDIER_' + team + '_BTR');
            });
            list.appendChild(btnBtr);
        });
    },

    renderMapList(forGame = false) {
        const list = document.getElementById('map-list');
        list.innerHTML = '';
        const names = Storage.listMapNames();
        if (names.length === 0) { list.innerHTML = '<div style="padding:20px;text-align:center;color:#666">Нет карт</div>'; return; }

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
                editBtn.onclick = (e) => { e.stopPropagation(); const m = Storage.loadMap(name); if(m) this.openEditor(m, name); };
                const delBtn = document.createElement('button');
                delBtn.textContent = 'Удалить';
                delBtn.onclick = async (e) => {
                    e.stopPropagation();
                    if (await this.showConfirm('Удаление', `Удалить карту «${name}»?`)) {
                        Storage.deleteMap(name);
                        this.renderMapList(false);
                    }
                };
                actions.appendChild(editBtn); actions.appendChild(delBtn);
                item.appendChild(actions);
            }
            list.appendChild(item);
        });
    },

    openEditor(map, name) {
        this.showScreen('editor');
        this.editor.setMap(map, name);
        document.querySelectorAll('#tool-list .tool-btn').forEach(b => b.classList.remove('active'));
        const gb = document.querySelector('#tool-list .tool-btn[data-type="GRASS"]'); if(gb) gb.classList.add('active');
        this.editor.setTool(DEFAULT_TILE);
    },

    startDistribute(team) {
        this.currentPlayerTeam = team;
        const enemyTeam = team === 'LAZAR' ? 'CERBER' : 'LAZAR';
        this.currentMapData = Storage.loadMap(this.currentMapName);

        this.distributeSoldiers = this.currentMapData.soldiers.filter(s => s.team === team && !s.isVehicle);
        this.selectedDistributeSoldier = null;
        this.rpgAssigned = false;

        this.distributeSoldiers.forEach(s => {
            s.weaponType = 'AK74';
            s.classType = 'ASSAULT';
        });

        const enemies = this.currentMapData.soldiers.filter(s => s.team === enemyTeam && !s.isVehicle);
        const classes = Object.keys(CLASSES);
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

        this.distributeSoldiers.forEach((s, index) => {
            const card = document.createElement('div');
            card.className = 'soldier-card' + (this.selectedDistributeSoldier === s ? ' active' : '');
            const isReady = s.classType && s.weaponType;

            card.innerHTML = `
                <img src="assets/soldiers/${s.team.toLowerCase()}.png" alt="Soldier">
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
                btn.onclick = () => { s.applyClass(key); this.renderDistributeUI(); };
                classRow.appendChild(btn);
            });

            const weaponRow = document.getElementById('weapon-select-row');
            weaponRow.innerHTML = '';
            Object.entries(WEAPONS).forEach(([key, val]) => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn weapon-btn' + (s.weaponType === key ? ' active' : '');
                btn.textContent = val.name;
                if (key === 'RPG7' && this.rpgAssigned && s.weaponType !== 'RPG7') {
                    btn.classList.add('disabled');
                }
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
        const game = new Game(document.getElementById('game-canvas'), this.currentMapData, this.currentPlayerTeam);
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

        box.innerHTML = `
            <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ПРОТИВНИК' : 'ВАШ СОЛДАТ'}</div>
            <div class="info-line"><span class="label">Класс:</span><span class="value">${cls.label}</span></div>
            <div class="info-line"><span class="label">Оружие:</span><span class="value">${weapon.name}</span></div>
            <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}</span></div>
            <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}</span></div>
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

    // --- Модальные окна ---
    showModal(title, text, buttons) {
        document.getElementById('modal-title').textContent = title;
        document.getElementById('modal-text').textContent = text;

        const btnContainer = document.getElementById('modal-buttons');
        btnContainer.innerHTML = '';

        buttons.forEach(b => {
            const btn = document.createElement('button');
            btn.className = 'menu-btn ' + (b.class || '');
            btn.textContent = b.label;
            btn.onclick = () => {
                if (b.onClick) b.onClick();
                this.hideModal();
            };
            btnContainer.appendChild(btn);
        });

        document.getElementById('modal-overlay').classList.add('active');
    },

    hideModal() {
        document.getElementById('modal-overlay').classList.remove('active');
        this.modalResolver = null;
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

        if (win) {
            title.textContent = 'ПОБЕДА';
            title.style.color = '#9f9';
            desc.textContent = 'Вражеская команда уничтожена.';
        } else {
            title.textContent = 'ПОРАЖЕНИЕ';
            title.style.color = '#f88';
            desc.textContent = 'Ваша команда уничтожена.';
        }

        overlay.classList.add('active');
    },

    showScreen(key) {
        Object.values(this.screens).forEach(s => s.classList.remove('active'));
        if (this.screens[key]) this.screens[key].classList.add('active');
    }
};