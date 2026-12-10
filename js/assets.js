const Assets = {
    images: {},
    sounds: {},
    audioCtx: null,
    ambientNode: null,
    menuNode: null,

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

    playSound(key, volume = 1.0, loop = false) {
        const original = this.sounds[key];
        if (!original) return null;
        const snd = original.cloneNode();
        snd.volume = volume;
        snd.loop = loop;
        snd.play().catch(e => console.warn('Ошибка воспроизведения:', e));
        return snd;
    },

    stopSound(sndInstance) {
        if (sndInstance) {
            sndInstance.pause();
            sndInstance.currentTime = 0;
        }
    },

    // --- Web Audio API ---
    initAudio() {
        if (!this.audioCtx) {
            this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.audioCtx.state === 'suspended') {
            this.audioCtx.resume();
        }
    },

    startAmbient() {
        if (!this.audioCtx || this.ambientNode) return;

        // Генерация низкого гула для атмосферы боя
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        const filter = this.audioCtx.createBiquadFilter();

        osc.type = 'sawtooth';
        osc.frequency.value = 45; // Низкая частота

        filter.type = 'lowpass';
        filter.frequency.value = 150; // Глухой звук

        gain.gain.setValueAtTime(0, this.audioCtx.currentTime);
        gain.gain.linearRampToValueAtTime(0.15, this.audioCtx.currentTime + 2); // Плавное появление

        // Медленная модуляция для "дыхания" эмбиента
        const lfo = this.audioCtx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.2;
        const lfoGain = this.audioCtx.createGain();
        lfoGain.gain.value = 10;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.start();
        lfo.start();
        this.ambientNode = { osc, lfo, gain };
    },

    stopAmbient() {
        if (this.ambientNode) {
            const now = this.audioCtx.currentTime;
            this.ambientNode.gain.gain.linearRampToValueAtTime(0, now + 1);
            this.ambientNode.osc.stop(now + 1);
            this.ambientNode.lfo.stop(now + 1);
            this.ambientNode = null;
        }
    },

    startMenuOST() {
        if (!this.audioCtx || this.menuNode) return;

        // Мрачный синтезаторный аккорд
        const osc1 = this.audioCtx.createOscillator();
        const osc2 = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        const filter = this.audioCtx.createBiquadFilter();

        osc1.type = 'triangle';
        osc1.frequency.value = 110; // A2
        osc2.type = 'sine';
        osc2.frequency.value = 164.81; // E3

        filter.type = 'lowpass';
        filter.frequency.value = 400;

        gain.gain.setValueAtTime(0, this.audioCtx.currentTime);
        gain.gain.linearRampToValueAtTime(0.2, this.audioCtx.currentTime + 3);

        // Плавное затухание и нарастание
        const lfo = this.audioCtx.createOscillator();
        lfo.frequency.value = 0.1;
        const lfoGain = this.audioCtx.createGain();
        lfoGain.gain.value = 200;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc1.start(); osc2.start(); lfo.start();
        this.menuNode = { osc1, osc2, lfo, gain };
    },

    stopMenuOST() {
        if (this.menuNode) {
            const now = this.audioCtx.currentTime;
            this.menuNode.gain.gain.linearRampToValueAtTime(0, now + 1);
            this.menuNode.osc1.stop(now + 1);
            this.menuNode.osc2.stop(now + 1);
            this.menuNode.lfo.stop(now + 1);
            this.menuNode = null;
        }
    }
};