// Распределение ролей и снаряжения перед игрой.

Object.assign(UI, {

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
        if (this.currentMapData.mode === 'CAPTURE') {
            const error = CaptureMode.validate(this.currentMapData, teamSize);
            if (error) {
                this.showModal('Карта не готова', error, [{ label: 'ОК' }]);
                return;
            }
            CaptureMode.ensureRoster(this.currentMapData, teamSize);
        }
        this.distributeSoldiers = this.currentMapData.soldiers.filter(s => s.team === team && !s.isVehicle && !s.isTower);
        this.selectedDistributeSoldier = null;
        this.distributeSoldiers.forEach(s => s.applyWeapon('AK74'));
        CaptureMode.fillRoles(this.distributeSoldiers, teamSize);
        const enemies = this.currentMapData.soldiers.filter(s => s.team === enemyTeam && !s.isVehicle && !s.isTower);
        CaptureMode.fillRoles(enemies, teamSize);
        const enemyWeapons = CaptureMode.buildWeaponList(enemies.length, teamSize);
        enemies.forEach((e, i) => e.applyWeapon(WEAPONS[enemyWeapons[i]] ? enemyWeapons[i] : 'AK74'));
        this.showScreen('distribute');
        this.renderDistributeUI();
    },

    renderDistributeTeamSize() {
        const box = document.getElementById('distribute-team-size');
        if (!box) return;
        const current = this.currentTeamSize || CONFIG.TEAM_SIZES[0];
        box.innerHTML = '';
        CONFIG.TEAM_SIZES.filter(team => team.enabled).forEach(team => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'menu-btn' + (team.id === current.id ? ' active' : '');
            btn.textContent = team.label;
            btn.onclick = () => this.changeTeamSize(team);
            box.appendChild(btn);
        });
    },

    changeTeamSize(team) {
        if (!team || !this.currentMapData) return;
        if (this.currentTeamSize && team.id === this.currentTeamSize.id) return;
        this.currentMapData.teamSize = team.id;
        CaptureMode.syncRoster(this.currentMapData, team);
        this.startDistribute(this.currentPlayerTeam);
    },

    autoEquipPlayer() {
        if (!this.distributeSoldiers || !this.distributeSoldiers.length) return;
        const teamSize = this.currentTeamSize || this.editor.selectedTeamSize || CONFIG.TEAM_SIZES[0];
        const shuffled = this.distributeSoldiers.slice().sort(() => Math.random() - 0.5);
        CaptureMode.fillRoles(shuffled, teamSize);
        const weaponList = CaptureMode.buildWeaponList(shuffled.length, teamSize);
        shuffled.forEach((soldier, index) => {
            const weapon = weaponList[index];
            soldier.applyWeapon(WEAPONS[weapon] ? weapon : 'AK74');
        });
        this.selectedDistributeSoldier = null;
        this.renderDistributeUI();
        this.showMessage('Экипировка распределена автоматически');
    },

    renderDistributeUI() {
        const body = document.getElementById('distribute-body');
        if(!body) return;
        this.renderDistributeTeamSize();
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
        game.onCaptureChange = () => this.renderCaptureInfo(game);
        this.renderGameState(game);
        this.renderSoldierInfo(null);
        this.renderCaptureInfo(game);
        game.render();
        if (game.isRtt) this.showMessage('RTT: экспериментальный режим');
    }
});
