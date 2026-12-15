// Туман войны и видимость клеток.

Object.assign(Game.prototype, {

    _updateVisibility() {
        this.visibleEnemies.clear();
        if (this.isRtt) this.aiVisibleEnemies.clear();
        const players = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
        players.forEach(ps => {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            points.forEach(pt => {
                this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead).forEach(es => {
                    const dist = this._dist(pt.x, pt.y, es.x, es.y);
                    let visRange = ps.visibility;
                    if (this.isRtt) {
                        visRange = this._rttSightRange(ps);
                    } else {
                        const esTile = this.map.getTile(es.x, es.y);
                        if (esTile && esTile.type === 'FOREST' && es.revealedTurn === -1 && !ps.isTower) visRange = Math.min(visRange, 2);
                    }
                    if (dist <= visRange) this.visibleEnemies.add(es.id);
                });
            });
        });
        for (const es of this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead)) {
            if (this.tempVisibleTiles.has(`${es.x},${es.y}`)) this.visibleEnemies.add(es.id);
        }
        if (this.isRtt) {
            const playersNow = this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead);
            const enemiesNow = this.map.soldiers.filter(s => s.team === this.enemyTeam && !s.isDead);
            for (const enemy of enemiesNow) {
                const sight = this._rttSightRange(enemy);
                for (const player of playersNow) {
                    if (this._rttUnitDistance(enemy, player) <= sight) {
                        this.aiVisibleEnemies.add(player.id);
                    }
                }
            }
        }
        this.map.soldiers.forEach(s => { if (s.team === this.enemyTeam && s.revealedTurn !== -1 && !this.visibleEnemies.has(s.id)) s.revealedTurn = -1; });
    },

    _isVisible(x, y) {
        for (const ps of this.map.soldiers.filter(s => s.team === this.playerTeam && !s.isDead)) {
            const points = ps.isVehicle ? [{x: ps.x, y: ps.y}, {x: ps.x + 1, y: ps.y}] : [{x: ps.x, y: ps.y}];
            const vision = this.isRtt ? this._rttSightRange(ps) : ps.visibility;
            for (let pt of points) if (this._dist(pt.x, pt.y, x, y) <= vision) return true;
        }
        return this.tempVisibleTiles.has(`${x},${y}`);
    }
});
