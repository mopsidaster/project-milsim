window.addEventListener('load', async () => {
    try {
        const assetList = {
            // Тайлы
            GRASS:  'assets/tiles/grass.png',
            FOREST: 'assets/tiles/forest.png',
            HOUSE:  'assets/tiles/house.png',
            WATER:  'assets/tiles/water.png',

            // Дороги
            ROAD1:   'assets/tiles/road1.png',
            ROAD2:   'assets/tiles/road2.png',
            ROAD_R1: 'assets/tiles/road-r1.png',
            ROAD_R2: 'assets/tiles/road-r2.png',
            ROAD_R3: 'assets/tiles/road-r3.png',
            ROAD_R4: 'assets/tiles/road-r4.png',
            ROAD_C:  'assets/tiles/road-c.png',

            // Юниты
            LAZAR_S: 'assets/soldiers/lazar-s.png',
            CERBER_S: 'assets/soldiers/cerber-s.png',
            L_IN_FOREST: 'assets/soldiers/l-in-forest.png',
            C_IN_FOREST: 'assets/soldiers/c-in-forest.png',
            L_IN_HOUSE: 'assets/soldiers/l-in-house.png',
            C_IN_HOUSE: 'assets/soldiers/c-in-house.png',

            // Техника (названия оставляем прежними)
            BTR_LAZAR: 'assets/soldiers/btr-l.png',
            BTR_CERBER: 'assets/soldiers/btr-c.png',
            BM_LAZAR: 'assets/soldiers/bm-l.png',
            BM_CERBER: 'assets/soldiers/bm-c.png',
            WRECK_LAZAR: 'assets/soldiers/wreck-lazar.png',
            WRECK_CERBER: 'assets/soldiers/wreck-cerber.png',
            WRECK_BM_LAZAR: 'assets/soldiers/wreck-bm-lazar.png',
            WRECK_BM_CERBER: 'assets/soldiers/wreck-bm-cerber.png',
            TOWER_LAZAR: 'assets/soldiers/tower-lazar.png',
            TOWER_CERBER: 'assets/soldiers/tower-cerber.png',

            // Звуки
            SOUND_AK74:  'assets/sounds/ak74.mp3',
            SOUND_MOSIN: 'assets/sounds/mosin.mp3',
            SOUND_MP5:   'assets/sounds/mp5.mp3',
            SOUND_RPG:   'assets/sounds/rpg.mp3',
            SOUND_BTR:   'assets/sounds/btr.mp3',
            SOUND_UI_CLICK: 'assets/sounds/ui-click.wav'
        };
        for (let i = 0; i < 16; i++) {
            assetList[`TRENCH_${i}`] = `assets/tiles/trench-${i}.png`;
            assetList[`ROAD_${i}`] = `assets/tiles/road-auto-${i}.png`;
        }
        await Assets.load(assetList);

        const menuScreen = document.getElementById('screen-menu');
        menuScreen.style.backgroundImage = 'url(assets/panelka.jpg)';
        menuScreen.style.backgroundSize = 'cover';
        menuScreen.style.backgroundPosition = 'center';

        // --- Эффект параллакса для меню ---
        let mouseX = 0, mouseY = 0;
        let bgX = 0, bgY = 0;

        document.addEventListener('mousemove', (e) => {
            if (menuScreen.classList.contains('active')) {
                mouseX = (e.clientX / window.innerWidth - 0.5) * 20;
                mouseY = (e.clientY / window.innerHeight - 0.5) * 20;
            }
        });

        function animateMenu() {
            if (menuScreen.classList.contains('active')) {
                bgX += (mouseX - bgX) * 0.05;
                bgY += (mouseY - bgY) * 0.05;
                menuScreen.style.backgroundPosition = `calc(50% + ${bgX}px) calc(50% + ${bgY}px)`;
            }
            requestAnimationFrame(animateMenu);
        }
        animateMenu();

        const editor = new Editor(document.getElementById('editor-canvas'));
        UI.init(editor);
        UI.showScreen('menu');
    } catch (err) {
        console.error(err);
        document.body.innerHTML = `<pre style="color:red;padding:20px">${err.message}</pre>`;
    }
});
