// Действия юнитов, окопы, разведвышка и смена хода.

Object.assign(Game.prototype, {

    _updateMorale() {
        ['LAZAR', 'CERBER'].forEach(team => {
            const hasCommander = this.map.soldiers.some(s =>
                s.team === team && s.classType === 'COMMANDER' && !s.isDead
            );
            this.map.soldiers.forEach(s => {
                if (s.team === team && !s.isVehicle && !s.isTower) {
                    s.applyMorale(hasCommander);
                    s.setInTrench(this._isInTrench(s));
                }
            });
        });
    },

    _isInTrench(soldier) {
        const tile = this.map.getTile(soldier.x, soldier.y);
        return !!(tile && tile.type === 'TRENCH');
    },

    setActionMode(mode) {
        if (this.isRtt) return;
        if (!this.selectedSoldier || this.phase !== 'PLAYER') return;
        if (mode === 'DIG') {
            if (this.selectedSoldier.classType !== 'BUILDER' || this.selectedSoldier.isVehicle) return;
            if (this.selectedSoldier.movePointsLeft < 3) {
                this.onMessage('Для окопа нужно 3 очка передвижения');
                return;
            }
        }
        if (mode === 'BUILD_TOWER') {
            const error = this.getTowerBuildError(this.selectedSoldier);
            if (error) {
                this.onMessage(error);
                return;
            }
        }
        const selected = this.selectedSoldier;
        if (mode === 'HEAL' && (selected.classType !== 'MEDIC' || !selected.hasMedicCharge)) return;
        if (mode === 'ENTER' && selected.isVehicle) return;
        if (mode === 'EXIT' && (!selected.isVehicle || selected.passengers.length === 0)) return;
        if (mode === 'BINOCULAR' && (selected.classType !== 'SCOUT' || selected.binocularUses <= 0)) return;
        this.actionMode = mode;
        const hints = {
            HEAL: 'Выберите раненого союзника в радиусе 3 клеток',
            ENTER: 'Кликните по союзной технике для посадки',
            EXIT: 'Кликните по клетке рядом с техникой для высадки',
            BINOCULAR: 'Кликните по клетке для наблюдения (радиус 4)',
            SHOOT: 'Кликните по видимому врагу'
        };
        if (hints[mode]) this.onMessage(hints[mode]);
        this.onStateChange();
        this.render();
    },

    _isDiggable(tile) {
        if (!tile || !tile.passable) return false;
        if (tile.type === 'TRENCH' || tile.type === 'HOUSE' || tile.type === 'WATER') return false;
        return !tile.type.startsWith('ROAD');
    },

    getTowerBuildError(builder) {
        if (!builder || builder.isVehicle || builder.isTower || builder.classType !== 'BUILDER') {
            return 'Нужен строитель';
        }
        if (this.map.soldiers.some(s => s.isTower && s.team === builder.team && !s.isDead)) {
            return 'У команды уже есть разведвышка';
        }
        const nearby = this.map.soldiers.filter(s =>
            s.team === builder.team && !s.isDead && !s.isVehicle && !s.isTower &&
            s.id !== builder.id && this._dist(builder.x, builder.y, s.x, s.y) <= 1
        );
        if (!nearby.some(s => s.classType === 'COMMANDER')) return 'Рядом нужен командир';
        if (!nearby.some(s => s.classType !== 'COMMANDER')) return 'Рядом нужен ещё один солдат';
        return null;
    },

    _handleDig(builder, x, y) {
        if (!builder || builder.classType !== 'BUILDER') return;
        if (builder.movePointsLeft < 3) {
            this.onMessage('Для окопа нужно 3 очка передвижения');
            return;
        }
        if (this._dist(builder.x, builder.y, x, y) > 1) {
            this.onMessage('Окоп можно копать только рядом со строителем');
            return;
        }
        const tile = this.map.getTile(x, y);
        if (!this._isDiggable(tile)) {
            this.onMessage('Здесь нельзя выкопать окоп');
            return;
        }
        const occupant = this.map.getSoldierAt(x, y);
        if (occupant && (occupant.isVehicle || occupant.isTower)) {
            this.onMessage('Клетка занята техникой или вышкой');
            return;
        }

        tile.type = 'TRENCH';
        tile.variant = null;
        builder.movePointsLeft -= 3;
        this.actionMode = 'MOVE';
        this._updateMorale();
        this.onMessage('Окоп готов');
        this.onStateChange();
        this.render();
    },

    _handleBuildTower(builder, x, y) {
        if (!builder || builder.classType !== 'BUILDER') return;
        const error = this.getTowerBuildError(builder);
        if (error) {
            this.onMessage(error);
            return;
        }
        if (this._dist(builder.x, builder.y, x, y) > 1) {
            this.onMessage('Вышку можно построить только рядом со строителем');
            return;
        }
        const tile = this.map.getTile(x, y);
        if (!tile || !tile.passable) {
            this.onMessage('Здесь нельзя построить вышку');
            return;
        }
        if (this.map.getSoldierAt(x, y)) {
            this.onMessage('Клетка занята');
            return;
        }

        const tower = new Tower(Date.now(), builder.team, x, y);
        this.map.addSoldier(tower);
        this.actionMode = 'MOVE';
        this._updateVisibility();
        this._updateMorale();
        this.onMessage('Разведвышка построена');
        this.onStateChange();
        this.render();
    },

    endPlayerTurn() {
        if (this.isRtt) return;
        if (this.phase !== 'PLAYER') return;
        this.phase = 'ENEMY';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.onStateChange();
        this.render();
        setTimeout(() => this._runEnemyAI(), 400);
    },

    _startPlayerTurn() {
        this.turn++;
        this.phase = 'PLAYER';
        this.selectedSoldier = null;
        this.actionMode = 'MOVE';
        this.map.soldiers.forEach(s => {
            if (s.team === this.playerTeam && !s.isTower) s.resetTurnActions();
        });
        this._updateMorale();

        for (const [key, turns] of this.tempVisibleTiles.entries()) {
            const left = turns - 1;
            if (left <= 0) this.tempVisibleTiles.delete(key);
            else this.tempVisibleTiles.set(key, left);
        }
        this._updateVisibility();
        this.onStateChange();
        this.render();
    }
});
