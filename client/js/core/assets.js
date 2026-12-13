const Assets = {
    images: {},
    sounds: {},
    musicTracks: [],

    musicVolume: parseFloat(localStorage.getItem('milsim_musicVol')) || 0.5,
    sfxVolume: parseFloat(localStorage.getItem('milsim_sfxVol')) || 0.8,
    uiVolume: parseFloat(localStorage.getItem('milsim_uiVol')) || 0.8,

    bgMusic: null,
    isMusicPlaying: false,
    currentMusicKey: null,
    watchdog: null,

    async load(list) {
        this.bgMusic = new Audio();
        this.bgMusic.loop = true;

        // 1. Загрузка статических ресурсов (картинки, звуки)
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

        await Promise.all(promises);

        // 2. Загрузка музыки через манифест
        try {
            const res = await fetch('assets/music/manifest.json');
            if (res.ok) {
                const trackFiles = await res.json();
                this.musicTracks = trackFiles;
            }
        } catch (e) {
            console.warn('Не удалось загрузить список музыки (manifest.json):', e);
        }
    },

    getImage(key) { return this.images[key]; },

    playSound(key, volumeMultiplier = 1.0, loop = false) {
        const original = this.sounds[key];
        if (!original) return null;
        const snd = original.cloneNode();
        snd.volume = Math.min(1, this.sfxVolume * volumeMultiplier);
        snd.loop = loop;
        snd.play().catch(() => {});
        return snd;
    },

    playUiSound(key, volumeMultiplier = 1.0) {
        const original = this.sounds[key];
        if (!original) return null;
        const snd = original.cloneNode();
        snd.volume = Math.min(1, this.uiVolume * volumeMultiplier);
        snd.play().catch(() => {});
        return snd;
    },

    playMusic(index, loop = true) {
        if (!this.musicTracks || this.musicTracks.length === 0) return;
        if (index >= this.musicTracks.length) index = 0;

        this.stopMusic();

        const file = this.musicTracks[index];
        this.bgMusic.src = `assets/music/${file}`;
        this.bgMusic.volume = this.musicVolume;
        this.bgMusic.loop = loop;

        this.currentMusicKey = index;
        this.isMusicPlaying = true;

        this.bgMusic.play().catch(e => {
            console.warn('Музыка ждет клика пользователя:', e.message);
        });

        if (!this.watchdog) {
            this.watchdog = setInterval(() => this._watchdogCheck(), 1000);
        }
    },

    playRandomMenuMusic() {
        if (this.musicTracks.length === 0) return null;
        const randomIndex = Math.floor(Math.random() * this.musicTracks.length);
        this.playMusic(randomIndex, true);
    },

    stopMusic() {
        this.isMusicPlaying = false;
        if (this.bgMusic) {
            this.bgMusic.pause();
        }
    },

    _watchdogCheck() {
        if (this.isMusicPlaying && this.bgMusic && this.bgMusic.paused) {
            if (document.visibilityState === 'visible') {
                this.bgMusic.play().catch(() => {});
            }
        }
    },

    setMusicVolume(val) {
        this.musicVolume = val;
        localStorage.setItem('milsim_musicVol', val);
        if (this.bgMusic) this.bgMusic.volume = val;
    },

    setSfxVolume(val) {
        this.sfxVolume = val;
        localStorage.setItem('milsim_sfxVol', val);
    },

    setUiVolume(val) {
        this.uiVolume = val;
        localStorage.setItem('milsim_uiVol', val);
    }
};