class Soldier {
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.isBtr = false;
        this.isVehicle = false;
        this.width = 1;
        this.classType = 'ASSAULT';
        this.weaponType = 'AK74';

        this.maxHp = BASE_STATS.hp;
        this.hp = BASE_STATS.hp;
        this.maxArmor = BASE_STATS.armor;
        this.armor = BASE_STATS.armor;
        this.visibility = BASE_STATS.visibility;

        this.hasMedicCharge = false;
        this.binocularUses = 0;
        this.revealedTurn = -1;
        this.isDead = false;

        this.movePointsLeft = CONFIG.MOVE_POINTS;
        this.shotsLeft = CONFIG.SHOTS_PER_TURN;
        this.roadBonusUsed = false;
    }

    applyClass(classType) {
        this.classType = classType;
        const def = CLASSES[classType];
        this.maxHp += def.hpMod;
        this.hp = this.maxHp;
        this.maxArmor += def.armorMod;
        this.armor = this.maxArmor;
        this.visibility += def.visMod;

        if (classType === 'MEDIC') this.hasMedicCharge = true;
        if (classType === 'SCOUT') this.binocularUses = CONFIG.BINOCULAR_USES;
    }

    applyWeapon(weaponType) {
        this.weaponType = weaponType;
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
        this.movePointsLeft = CONFIG.MOVE_POINTS;
        this.shotsLeft = CONFIG.SHOTS_PER_TURN;
        this.roadBonusUsed = false;
    }
}