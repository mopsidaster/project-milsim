class Particle {
    constructor(x, y, type, targetX, targetY) {
        this.x = x;
        this.y = y;
        this.type = type; // 'fire', 'explosion', 'tracer', 'smoke'
        this.life = 1.0;
        this.decay = 0.02;
        this.particles = [];

        if (type === 'explosion') {
            this.life = 1.5;
            this.decay = 0.02;
            for (let i = 0; i < 40; i++) {
                this.particles.push({
                    x: 0, y: 0,
                    vx: (Math.random() - 0.5) * 15,
                    vy: (Math.random() - 0.5) * 15,
                    size: Math.random() * 6 + 2,
                    color: Math.random() > 0.6 ? '#ff0000' : (Math.random() > 0.5 ? '#ff4d00' : '#ffcc00')
                });
            }
        } else if (type === 'fire') {
            for (let i = 0; i < 6; i++) { // Меньше частиц огня
                this.particles.push({
                    x: (Math.random() - 0.5) * 8,
                    y: (Math.random() - 0.5) * 8,
                    vx: (Math.random() - 0.5) * 0.5,
                    vy: -Math.random() * 1 - 0.5,
                    size: Math.random() * 3 + 2,
                    color: Math.random() > 0.7 ? '#ff2200' : (Math.random() > 0.5 ? '#ff6600' : '#ffaa00')
                });
            }
        } else if (type === 'smoke') {
            // Косметический дым: мало частиц, маленькие, без блуждания
            for (let i = 0; i < 3; i++) {
                this.particles.push({
                    x: (Math.random() - 0.5) * 6,
                    y: (Math.random() - 0.5) * 6,
                    vx: 0, // Строго вверх
                    vy: -0.2 - Math.random() * 0.3,
                    size: Math.random() * 2 + 2, // 2-4 px
                    color: '#444'
                });
            }
        } else if (type === 'tracer') {
            this.targetX = targetX;
            this.targetY = targetY;
            this.life = 0.15;
            this.decay = 0.05;
        }
    }

    update() {
        if (this.type === 'explosion') {
            this.particles.forEach(p => {
                p.x += p.vx * 0.8;
                p.y += p.vy * 0.8;
                p.size *= 0.94;
                p.vx *= 0.95;
                p.vy *= 0.95;
            });
            this.life -= this.decay;
        } else if (this.type === 'fire') {
            this.particles.forEach(p => {
                p.x += p.vx * 0.5;
                p.y += p.vy * 0.5;
                p.vx += (Math.random() - 0.5) * 0.2; // Легкое блуждание
                p.vy += (Math.random() - 0.5) * 0.2 - 0.05;
                p.size *= 0.98;

                // Ограничиваем разлет
                if (Math.abs(p.x) > 8) p.vx *= -0.5;
                if (Math.abs(p.y) > 8) p.vy *= -0.5;
            });
        } else if (this.type === 'smoke') {
            this.particles.forEach(p => {
                // Дым плавно поднимается строго вверх, без случайного блуждания
                p.y += p.vy;
                p.size += 0.05; // Очень медленно расширяется
                if (Math.abs(p.x) > 4) p.x = 0; // Не улетает в сторону
            });
        } else if (this.type === 'tracer') {
            this.life -= this.decay;
        }
    }

    draw(ctx, ts) {
        if (this.type === 'tracer') {
            const startX = this.x * ts + ts/2;
            const startY = this.y * ts + ts/2;
            const endX = this.targetX * ts + ts/2;
            const endY = this.targetY * ts + ts/2;

            const grad = ctx.createLinearGradient(startX, startY, endX, endY);
            grad.addColorStop(0, `rgba(255, 255, 255, ${this.life})`);
            grad.addColorStop(0.5, `rgba(255, 200, 0, ${this.life})`);
            grad.addColorStop(1, `rgba(255, 0, 0, ${this.life})`);

            ctx.strokeStyle = grad;
            ctx.lineWidth = 4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(startX, startY);
            ctx.lineTo(endX, endY);
            ctx.stroke();

            ctx.strokeStyle = `rgba(255, 255, 255, ${this.life})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
        } else if (this.type === 'smoke') {
            // Дым рисуется очень прозрачным и маленьким
            this.particles.forEach(p => {
                if (p.size > 0.5) {
                    ctx.fillStyle = `rgba(60, 60, 60, 0.15)`; // Почти прозрачный
                    ctx.fillRect(
                        this.x * ts + ts/2 + p.x,
                        this.y * ts + ts/2 + p.y,
                        p.size, p.size
                    );
                }
            });
        } else {
            this.particles.forEach(p => {
                if (p.size > 0.5) {
                    ctx.fillStyle = p.color;
                    let alpha = (this.type === 'explosion') ? Math.min(1, this.life) : 0.8;
                    ctx.globalAlpha = alpha;
                    ctx.fillRect(
                        this.x * ts + ts/2 + p.x,
                        this.y * ts + ts/2 + p.y,
                        p.size, p.size
                    );
                }
            });
            ctx.globalAlpha = 1.0;
        }
    }
}