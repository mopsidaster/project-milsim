const Assets = {
    images: {},
    sounds: {},

    // Настройки громкости (0.0 - 1.0)
    musicVolume: 0.5,
    sfxVolume: 0.8,

    currentMenuMusic: null,
    currentAmbientMusic: null,

    load(list) {
        const promises = Object.entries(list).map(([key, src]) => {
            return new Promise((resolve, reject) => {
                if (src.endsWith('.png') || src.endsWith('.jpg')) {
                    const img = new Image();
                    img.onload  = () => { this.images[key] = img; resolve(); };
                    img.onerror = () => reject(new Error(`Не загрузилось: ${src}`));
                    img.src = src;
                } else {
                    const audio = new Audio();
                    audio.addEventListener('canplaythrough', () => { this.sounds[key] = audio; resolve(); }, { once: true });
                    audio.addEventListener('error', () => reject(new Error(`Ошибка аудио: ${src}`)), { once: true });
                    audio.src = src;
                    audio.load();
                }
            });
        });
        return Promise.all(promises);
    },

    getImage(key) { return this.images[key]; },

    playSound(key, volumeMultiplier = 1.0, loop = false) {
        const original = this.sounds[key];
        if (!original) return null;

        const snd = original.cloneNode();
        snd.volume = Math.min(1, this.sfxVolume * volumeMultiplier);
        snd.loop = loop;
        snd.play().catch(e => console.warn('Ошибка воспроизведения:', e));
        return snd;
    },

    playMusic(key, loop = true) {
        const original = this.sounds[key];
        if (!original) return null;

        // Останавливаем предыдущую музыку
        this.stopMusic();

        const snd = original.cloneNode();
        snd.volume = this.musicVolume;
        snd.loop = loop;
        snd.play().catch(e => console.warn('Ошибка воспроизведения музыки:', e));
        return snd;
    },

    stopMusic() {
        if (this.currentMenuMusic) { this.currentMenuMusic.pause(); this.currentMenuMusic = null; }
        if (this.currentAmbientMusic) { this.currentAmbientMusic.pause(); this.currentAmbientMusic = null; }
    },

    stopSound(sndInstance) {
        if (sndInstance) {
            sndInstance.pause();
            sndInstance.currentTime = 0;
        }
    },

    setMusicVolume(val) {
        this.musicVolume = val;
        if (this.currentMenuMusic) this.currentMenuMusic.volume = val;
        if (this.currentAmbientMusic) this.currentAmbientMusic.volume = val;
    },

    setSfxVolume(val) {
        this.sfxVolume = val;
    }
};