class Vehicle {
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.isBtr = true;   // Флаг для совместимости
        this.isVehicle = true; // Флаг типа
        this.width = 2;      // БТР занимает 2 клетки по горизонтали

        this.maxHp = BTR_STATS.maxHp;
        this.hp = BTR_STATS.maxHp;
        this.maxArmor = BTR_STATS.maxArmor;
        this.armor = BTR_STATS.maxArmor;
        this.visibility = BTR_STATS.visibility;

        this.passengers = []; // Солдаты внутри
        this.isDead = false;

        this.movePointsLeft = CONFIG.MOVE_POINTS + 2;
        this.shotsLeft = 1; // Строго 1 выстрел за ход
        this.roadBonusUsed = false;
    }

    takeDamage(hpDmg, armorDmg) {
        this.armor -= armorDmg;
        if (this.armor < 0) {
            this.hp += this.armor; // Остаток урона по броне переходит в HP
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