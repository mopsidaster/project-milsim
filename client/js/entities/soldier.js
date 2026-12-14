class Soldier {
    constructor(id, team, x, y) {
        this.id = id;
        this.team = team;
        this.x = x;
        this.y = y;
        this.isVehicle = false;
        this.width = 1;
        this.classType = 'ASSAULT';
        this.weaponType = 'AK74';

        this.baseMaxHp = BASE_STATS.hp;
        this.baseMaxArmor = BASE_STATS.armor;
        this.maxHp = this.baseMaxHp;
        this.hp = this.maxHp;
        this.maxArmor = this.baseMaxArmor;
        this.armor = this.maxArmor;
        this.visibility = BASE_STATS.visibility;

        this.hasMedicCharge = false;
        this.binocularUses = 0;
        this.revealedTurn = -1;
        this.isDead = false;
        this.moraleActive = false;
        this.inTrench = false;
        this.movePointsLeft = CONFIG.MOVE_POINTS;
        this.shotsLeft = CONFIG.SHOTS_PER_TURN;
        this.roadBonusUsed = false;
    }

    applyClass(classType) {
        this.classType = classType;
        const def = CLASSES[classType];

        // Сначала сбрасываем к базовым + модификатор класса
        this.baseMaxHp = BASE_STATS.hp + def.hpMod;
        this.baseMaxArmor = BASE_STATS.armor + def.armorMod;
        this.visibility = BASE_STATS.visibility + def.visMod;

        this.maxHp = this.baseMaxHp;
        this.maxArmor = this.baseMaxArmor;
        this.hp = this.maxHp;
        this.armor = this.maxArmor;
        this.moraleActive = false;
        this.inTrench = false;

        if (classType === 'MEDIC') this.hasMedicCharge = true;
        if (classType === 'SCOUT') this.binocularUses = CONFIG.BINOCULAR_USES;
    }

    applyWeapon(weaponType) {
        this.weaponType = weaponType;
    }

    // Пересчитывает максимумы и текущие HP/броню с учётом всех действующих бонусов
    _recalculateStats() {
        const moraleHp = this.moraleActive ? MORALE_BONUS.hp : 0;
        const moraleArmor = this.moraleActive ? MORALE_BONUS.armor : 0;
        const trenchHp = this.inTrench ? TRENCH_BONUS.hp : 0;
        const trenchArmor = this.inTrench ? TRENCH_BONUS.armor : 0;
        const newMaxHp = this.baseMaxHp + moraleHp + trenchHp;
        const newMaxArmor = this.baseMaxArmor + moraleArmor + trenchArmor;
        const hpGain = Math.max(0, newMaxHp - this.maxHp);
        const armorGain = Math.max(0, newMaxArmor - this.maxArmor);

        this.maxHp = newMaxHp;
        this.maxArmor = newMaxArmor;
        this.hp = Math.min(this.maxHp, Math.max(1, this.hp + hpGain));
        this.armor = Math.min(this.maxArmor, Math.max(0, this.armor + armorGain));
    }

    // Бонус морали от командира (вызывается из Game)
    applyMorale(active) {
        const next = !!active && this.classType !== 'COMMANDER';
        if (this.moraleActive === next) return;
        this.moraleActive = next;
        this._recalculateStats();
    }

    // Бонусы нахождения в окопе: +2 HP, +2 броня
    setInTrench(active) {
        const next = !!active;
        if (this.inTrench === next) return;
        this.inTrench = next;
        this._recalculateStats();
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
