class Tower {
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.isTower = true;
        this.isVehicle = false;
        this.width = 1;

        this.maxHp = TOWER_STATS.maxHp;
        this.hp = this.maxHp;
        this.maxArmor = TOWER_STATS.maxArmor;
        this.armor = this.maxArmor;
        this.visibility = TOWER_STATS.visibility;
        this.isDead = false;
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

    resetTurnActions() {}
}
