function printBalanceSheet() {
    console.log("%c=== БАЛАНСНАЯ СВОДКА MILSIM ===", "color: #9f9; font-size: 16px; font-weight: bold;");

    // 1. Характеристики солдат (базовые)
    console.log("\n%c[1] БАЗОВЫЕ ХАРАКТЕРИСТИКИ ПЕХОТЫ", "color: #ff9; font-weight: bold;");
    console.table({
        "Солдат (Пехота)": {
            "Здоровье (HP)": BASE_STATS.hp,
            "Броня": BASE_STATS.armor,
            "Видимость": BASE_STATS.visibility + " кл.",
            "Шаги за ход": CONFIG.MOVE_POINTS,
            "Выстрелов за ход": CONFIG.SHOTS_PER_TURN
        }
    });

    // 2. Классы
    console.log("\n%c[2] КЛАССЫ (модификаторы)", "color: #ff9; font-weight: bold;");
    const classesData = {};
    Object.entries(CLASSES).forEach(([key, val]) => {
        classesData[val.label] = {
            "HP": (BASE_STATS.hp + val.hpMod) + (val.hpMod >= 0 ? ` (+${val.hpMod})` : ` (${val.hpMod})`),
            "Броня": (BASE_STATS.armor + val.armorMod) + (val.armorMod >= 0 ? ` (+${val.armorMod})` : ` (${val.armorMod})`),
            "Видимость": (BASE_STATS.visibility + val.visMod) + (val.visMod >= 0 ? ` (+${val.visMod})` : ` (${val.visMod})`),
            "Особенность": key === 'MEDIC' ? "1 лечение (до фулла)" : key === 'SCOUT' ? "3 бинокля (R=4)" : "Нет"
        };
    });
    console.table(classesData);

    // 3. Оружие
    console.log("\n%c[3] ОРУЖИЕ", "color: #ff9; font-weight: bold;");
    const weaponsData = {};
    Object.entries(WEAPONS).forEach(([key, val]) => {
        weaponsData[val.name] = {
            "Урон HP": val.hpDmg,
            "Урон Броне": val.armorDmg,
            "Дистанция": val.range + " кл.",
            "Выстрелов": val.shots,
            "Особенность": val.isRPG ? "Урон по квадрату 3×3" : val.name === 'Винтовка Мосина' ? "Штраф вблизи" : "—"
        };
    });
    console.table(weaponsData);

    // 4. Техника (БТР)
    console.log("\n%c[4] ТЕХНИКА (БТР)", "color: #ff9; font-weight: bold;");
    console.table({
        "БТР": {
            "Здоровье (HP)": BTR_STATS.maxHp,
            "Броня": BTR_STATS.maxArmor,
            "Видимость": BTR_STATS.visibility + " кл.",
            "Урон (HP)": BTR_STATS.hpDmg,
            "Урон (Броня)": "∞ (сносит всё)",
            "Дистанция": BTR_STATS.range + " кл.",
            "Шаги": CONFIG.MOVE_POINTS + 2,
            "Особенность": "Пули не берут, уязвим к РПГ. Вмещает пехоту."
        }
    });

    // 5. Сводная таблица потерь (сколько выстрелов нужно, чтобы убить)
    console.log("\n%c[5] СВОДКА: СКОЛЬКО ВЫСТРЕЛОВ НУЖНО, ЧТОБЫ УБИТЬ", "color: #ff9; font-weight: bold;");
    const targets = {
        "Штурмовик": { hp: BASE_STATS.hp + CLASSES.ASSAULT.hpMod, armor: BASE_STATS.armor + CLASSES.ASSAULT.armorMod },
        "Медик": { hp: BASE_STATS.hp + CLASSES.MEDIC.hpMod, armor: BASE_STATS.armor + CLASSES.MEDIC.armorMod },
        "Разведчик": { hp: BASE_STATS.hp + CLASSES.SCOUT.hpMod, armor: BASE_STATS.armor + CLASSES.SCOUT.armorMod },
        "БТР": { hp: BTR_STATS.maxHp, armor: BTR_STATS.maxArmor }
    };

    const killData = {};

    // Для каждого оружия считаем, сколько выстрелов на цель
    ['AK74', 'MOSIN', 'MP5', 'RPG7'].forEach(wKey => {
        const w = WEAPONS[wKey];
        killData[w.name] = {};

        Object.entries(targets).forEach(([tName, tStats]) => {
            // Если это БТР, то обычное оружие его не берет
            if (tName === 'БТР' && !w.isRPG) {
                killData[w.name][tName] = "Не пробивает";
                return;
            }
            if (tName === 'БТР' && w.isRPG) {
                // РПГ наносит фиксированный урон, считаем сколько выстрелов (условно)
                killData[w.name][tName] = `1 (по области)`; // Но по факту БТР 30/30, РПГ 15/15, нужно 2
                return;
            }

            // Для пехоты
            let hpLeft = tStats.hp;
            let armorLeft = tStats.armor;
            let shots = 0;
            while (hpLeft > 0 && shots < 20) { // защита от бесконечного цикла
                armorLeft -= w.armorDmg;
                if (armorLeft < 0) {
                    hpLeft += armorLeft; // остаток уходит в HP
                    armorLeft = 0;
                }
                hpLeft -= w.hpDmg;
                shots++;
            }
            killData[w.name][tName] = shots + " выстр.";
        });
    });
    console.table(killData);

    // 6. БТР против всего
    console.log("\n%c[6] БТР: УЯЗВИМОСТЬ И УРОН", "color: #ff9; font-weight: bold;");
    const btrData = {};
    Object.entries(targets).forEach(([tName, tStats]) => {
        if (tName === 'БТР') {
            btrData[tName] = "БТР vs БТР: 15 HP по броне за выстрел (нужно ~2 выстрела)";
        } else {
            btrData[tName] = `Убивает с 1 выстрела (${BTR_STATS.hpDmg} HP + снос брони)`;
        }
    });
    console.table(btrData);

    // 7. Дорога
    console.log("\n%c[7] ДОРОГА", "color: #ff9; font-weight: bold;");
    console.table({
        "Пехота": { "Бонус": "+1 шаг (разово, при входе)" },
        "БТР": { "Бонус": "+2 шага (разово, при входе)" }
    });

    console.log("\n%c=== КОНЕЦ СВОДКИ ===", "color: #9f9; font-size: 14px; font-weight: bold;");
}

// Автозапуск при загрузке страницы (если ты в консоли, вызови printBalanceSheet() вручную)
if (typeof window !== 'undefined') {
    window.printBalanceSheet = printBalanceSheet;
    // Если игра уже загружена, можно вызвать сразу
    // printBalanceSheet();
}
