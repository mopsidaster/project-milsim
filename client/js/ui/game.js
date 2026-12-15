// Игровой экран и информация о юните.

Object.assign(UI, {

    renderGameState(game) {
        const turnInfo = document.getElementById('turn-info');
        const actionBtns = document.querySelectorAll('.action-btn');
        const actionsTitle = document.getElementById('game-actions-title');
        const actionContainer = document.getElementById('action-buttons');
        const btnEndTurn = document.getElementById('btn-end-turn');
        const rttHint = document.getElementById('rtt-hint');
        const hotkeyHint = document.getElementById('turn-hotkey-hint');

        if (game.isRtt) {
            if (actionsTitle) actionsTitle.style.display = 'none';
            if (actionContainer) actionContainer.style.display = 'none';
            if (btnEndTurn) btnEndTurn.style.display = 'none';
            if (rttHint) rttHint.style.display = 'block';
            if (hotkeyHint) hotkeyHint.style.display = 'none';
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
        if (hotkeyHint) hotkeyHint.style.display = game.phase === 'PLAYER' ? '' : 'none';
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
        const capture = !!(window.currentGameInstance && window.currentGameInstance.isCaptureMode);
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
            const vehicleLabel = s.getLabel ? s.getLabel() : 'БТР';
            box.innerHTML = `
                <div class="info-title" style="color:${isEnemy ? '#f88' : '#9f9'}">${isEnemy ? 'ВРАЖЕСКАЯ' : 'ВАША'} ${vehicleLabel.toUpperCase()}</div>
                <div class="info-line"><span class="label">HP:</span><span class="value">${s.hp} / ${s.maxHp}</span></div>
                <div class="info-line"><span class="label">Броня:</span><span class="value">${s.armor} / ${s.maxArmor}</span></div>
                <div class="info-line"><span class="label">Пассажиры:</span><span class="value">${s.passengers.length}${Number.isFinite(s.capacity) ? ' / ' + s.capacity : ''}</span></div>
                ${capture ? `<div class="info-line"><span class="label">Возрождения:</span><span class="value">${s.respawnsLeft != null ? s.respawnsLeft : 0}</span></div>` : ''}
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
            ${capture ? `<div class="info-line"><span class="label">Возрождения:</span><span class="value">${s.respawnsLeft != null ? s.respawnsLeft : 0}</span></div>` : ''}
            ${s.inTrench ? `<div class="info-line"><span class="label">Укрытие:</span><span class="value">Окоп (+2 HP, +2 броня)</span></div>` : ''}
        `;
    },

    renderCaptureInfo(game) {
        const box = document.getElementById('capture-info');
        if (!box) return;
        if (!game || !game.capture) {
            box.style.display = 'none';
            box.innerHTML = '';
            return;
        }
        box.style.display = 'block';
        const capture = game.capture;
        const teamColor = t => t === 'LAZAR' ? '#4af' : t === 'CERBER' ? '#f44' : '#999';
        let html = '<div class="capture-title">Захват точек</div>';
        if (!capture.points.length) {
            html += '<div class="capture-point-meta">Нет точек захвата</div>';
        }
        capture.points.forEach(p => {
            const counts = game._captureCounts(p);
            const ownerText = p.owner ? TEAMS[p.owner].name : 'Нейтральна';
            const progressTeam = p.capturingTeam || p.owner;
            const pct = Math.max(0, Math.min(100, Math.round((p.progress || 0) * 100)));
            html += `<div class="capture-point">
                <div class="capture-point-head">
                    <span style="color:${teamColor(p.owner)}">${this.escapeHtml(p.name)}</span>
                    <span style="color:${teamColor(p.owner)}">${ownerText}</span>
                </div>
                <div class="capture-point-meta">${TEAMS.LAZAR.name}: ${counts.LAZAR} · ${TEAMS.CERBER.name}: ${counts.CERBER}</div>`;
            if (p.progress > 0 && p.capturingTeam) {
                html += `<div class="capture-bar"><div style="width:${pct}%;background:${teamColor(progressTeam)}"></div></div>
                    <div class="capture-point-meta">Захват: ${pct}% (${TEAMS[p.capturingTeam].name})</div>`;
            }
            html += '</div>';
        });
        if (capture.winTeam) {
            const remaining = Math.max(0, CONFIG.CAPTURE.WIN_HOLD_TIME - capture.winTimer);
            const pct = Math.max(0, Math.min(100, (capture.winTimer / CONFIG.CAPTURE.WIN_HOLD_TIME) * 100));
            html += `<div class="capture-win" style="color:${teamColor(capture.winTeam)}">Удержание: ${remaining.toFixed(1)} с</div>
                <div class="capture-bar"><div style="width:${pct}%;background:${teamColor(capture.winTeam)}"></div></div>`;
        } else {
            html += `<div class="capture-win dim">Все точки + преимущество ${CONFIG.CAPTURE.WIN_HOLD_TIME} с</div>`;
        }
        box.innerHTML = html;
    },

    showGameOver(win, reason = null) {
        const overlay = document.getElementById('game-overlay');
        const title = document.getElementById('overlay-title');
        const desc = document.getElementById('overlay-desc');
        if(overlay && title && desc) {
            if (reason === 'capture') {
                title.textContent = win ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
                title.style.color = win ? '#9f9' : '#f88';
                desc.textContent = win
                    ? 'Все точки захвачены, преимущество удержано.'
                    : 'Противник удержал все точки захвата.';
            } else if (win) {
                title.textContent = 'ПОБЕДА'; title.style.color = '#9f9'; desc.textContent = 'Вражеская команда уничтожена.';
            } else {
                title.textContent = 'ПОРАЖЕНИЕ'; title.style.color = '#f88'; desc.textContent = 'Ваша команда уничтожена.';
            }
            overlay.classList.add('active');
        }
    },

    _bindGameEvents() {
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

        const btnAutoDistribute = document.getElementById('btn-auto-distribute');
        if(btnAutoDistribute) btnAutoDistribute.addEventListener('click', () => this.autoEquipPlayer());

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
    }
});
