class Vehicle {
    constructor(id, team, x, y, vehicleType = 'BTR') {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.isVehicle = true;
        this.vehicleType = VEHICLE_TYPES[vehicleType] ? vehicleType : 'BTR';
        this.isBtr = this.vehicleType === 'BTR';
        this.stats = VEHICLE_TYPES[this.vehicleType];
        this.width = 2;

        this.maxHp = this.stats.maxHp;
        this.hp = this.stats.maxHp;
        this.maxArmor = this.stats.maxArmor;
        this.armor = this.stats.maxArmor;
        this.visibility = this.stats.visibility;
        this.capacity = this.stats.capacity != null ? this.stats.capacity : Infinity;

        this.passengers = [];
        this.isDead = false;
        this.movePointsLeft = CONFIG.MOVE_POINTS + 2;
        this.shotsLeft = 1;
        this.roadBonusUsed = false;
        this.respawnsLeft = null;
    }

    getLabel() {
        return this.vehicleType === 'BM' ? 'Бронемашина' : 'БТР';
    }

    spriteKey() {
        if (this.vehicleType === 'BM') {
            return this.team === 'LAZAR' ? 'BM_LAZAR' : 'BM_CERBER';
        }
        return this.team === 'LAZAR' ? 'BTR_LAZAR' : 'BTR_CERBER';
    }

    takeDamage(hpDmg, armorDmg) {
        this.armor -= armorDmg;
        if (this.armor < 0) {
            this.hp += this.armor;
            this.armor = 0;
        }
        this.hp -= hpDmg;
        if (this.hp <= 0) this.isDead = true;
    }

    resetTurnActions() {
        this.movePointsLeft = CONFIG.MOVE_POINTS + 2;
        this.shotsLeft = 1;
        this.roadBonusUsed = false;
    }
}
