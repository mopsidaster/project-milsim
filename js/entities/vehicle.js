class Vehicle {
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.isVehicle = true; // Главный флаг
        this.isBtr = true;     // Оставим для совместимости
        this.width = 2;

        this.maxHp = BTR_STATS.maxHp;
        this.hp = BTR_STATS.maxHp;
        this.maxArmor = BTR_STATS.maxArmor;
        this.armor = BTR_STATS.maxArmor;
        this.visibility = BTR_STATS.visibility;

        this.passengers = [];
        this.isDead = false;

        this.movePointsLeft = CONFIG.MOVE_POINTS + 2;
        this.shotsLeft = 1;
        this.roadBonusUsed = false;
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