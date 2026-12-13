const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const JWT_SECRET = 'MILSIM_SUPER_SECRET_KEY'; // В продакшене поменять!
const db = new Database('milsim.db');

// --- Инициализация БД ---
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nickname TEXT UNIQUE,
        password TEXT,
        bio TEXT DEFAULT '',
        avatar TEXT DEFAULT 'default.png',
        favorite_faction TEXT DEFAULT 'LAZAR',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS friendships (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        friend_id INTEGER,
        status TEXT DEFAULT 'pending',
        FOREIGN KEY(user_id) REFERENCES users(id),
        FOREIGN KEY(friend_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS community_maps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author_id INTEGER,
        name TEXT,
        data TEXT,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(author_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS map_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        map_id INTEGER,
        user_id INTEGER,
        rating INTEGER,
        comment TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(map_id) REFERENCES community_maps(id),
        FOREIGN KEY(user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        nickname TEXT,
        message TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
`);

// --- НАСТРОЙКА CORS ---
// Разрешаем запросы с любых IP (для Radmin VPN и локальной сети)
app.use(cors({
    origin: true, // Разрешаем все источники (включая 26.65.136.44)
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '50mb' }));
app.use('/uploads', express.static('uploads'));

if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const upload = multer({ storage });

// --- Middleware (Проверка токена) ---
const auth = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Нет токена' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.userId = decoded.id;
        next();
    } catch (e) {
        res.status(401).json({ error: 'Неверный токен' });
    }
};

// --- REST API ---

app.post('/api/register', async (req, res) => {
    const { nickname, password } = req.body;
    if (!nickname || !password) return res.status(400).json({ error: 'Введите ник и пароль' });

    try {
        const hash = await bcrypt.hash(password, 10);
        const stmt = db.prepare('INSERT INTO users (nickname, password) VALUES (?, ?)');
        const info = stmt.run(nickname, hash);
        const token = jwt.sign({ id: info.lastInsertRowid, nickname }, JWT_SECRET);
        res.json({ token, user: { id: info.lastInsertRowid, nickname, bio: '', avatar: 'default.png', favorite_faction: 'LAZAR' } });
    } catch (e) {
        if (e.message.includes('UNIQUE')) res.status(400).json({ error: 'Ник уже занят' });
        else res.status(500).json({ error: 'Ошибка сервера' });
    }
});

app.post('/api/login', async (req, res) => {
    const { nickname, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE nickname = ?').get(nickname);
    if (!user) return res.status(400).json({ error: 'Неверный ник или пароль' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ error: 'Неверный ник или пароль' });

    const token = jwt.sign({ id: user.id, nickname: user.nickname }, JWT_SECRET);
    res.json({ token, user });
});

app.put('/api/profile', auth, upload.single('avatar'), (req, res) => {
    const { bio, favoriteFaction } = req.body;
    let avatarPath = null;
    if (req.file) avatarPath = req.file.filename;

    if (avatarPath) {
        db.prepare('UPDATE users SET bio = ?, favorite_faction = ?, avatar = ? WHERE id = ?')
          .run(bio, favoriteFaction, avatarPath, req.userId);
    } else {
        db.prepare('UPDATE users SET bio = ?, favorite_faction = ? WHERE id = ?')
          .run(bio, favoriteFaction, req.userId);
    }

    const user = db.prepare('SELECT id, nickname, bio, avatar, favorite_faction FROM users WHERE id = ?').get(req.userId);
    res.json(user);
});

app.get('/api/users/search', auth, (req, res) => {
    const { q } = req.query;
    const users = db.prepare('SELECT id, nickname, avatar, favorite_faction FROM users WHERE nickname LIKE ?').all(`%${q}%`);
    res.json(users);
});

app.get('/api/users/:id', auth, (req, res) => {
    const user = db.prepare('SELECT id, nickname, bio, avatar, favorite_faction FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
    res.json(user);
});

app.post('/api/friends/add', auth, (req, res) => {
    const { friendId } = req.body;
    if (friendId === req.userId) return res.status(400).json({ error: 'Нельзя добавить себя' });

    try {
        db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(req.userId, friendId);
        res.json({ message: 'Заявка отправлена' });
    } catch (e) {
        res.status(400).json({ error: 'Заявка уже отправлена' });
    }
});

app.get('/api/friends', auth, (req, res) => {
    const friends = db.prepare(`
        SELECT u.id, u.nickname, u.avatar, f.status
        FROM friendships f
        JOIN users u ON f.friend_id = u.id
        WHERE f.user_id = ?
    `).all(req.userId);
    res.json(friends);
});

app.post('/api/maps/upload', auth, (req, res) => {
    const { name, description, data } = req.body;
    const stmt = db.prepare('INSERT INTO community_maps (author_id, name, description, data) VALUES (?, ?, ?, ?)');
    const info = stmt.run(req.userId, name, description, JSON.stringify(data));
    res.json({ id: info.lastInsertRowid, message: 'Карта загружена' });
});

app.get('/api/maps', auth, (req, res) => {
    const maps = db.prepare(`
        SELECT m.id, m.name, m.description, m.created_at, u.nickname as author,
               (SELECT AVG(rating) FROM map_reviews WHERE map_id = m.id) as avg_rating
        FROM community_maps m
        JOIN users u ON m.author_id = u.id
    `).all();
    res.json(maps);
});

app.get('/api/maps/:id', auth, (req, res) => {
    const map = db.prepare('SELECT * FROM community_maps WHERE id = ?').get(req.params.id);
    if (!map) return res.status(404).json({ error: 'Карта не найдена' });
    map.data = JSON.parse(map.data);
    res.json(map);
});

app.post('/api/maps/:id/review', auth, (req, res) => {
    const { rating, comment } = req.body;
    db.prepare('INSERT INTO map_reviews (map_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
      .run(req.params.id, req.userId, rating, comment);
    res.json({ message: 'Отзыв добавлен' });
});

app.get('/api/maps/:id/reviews', auth, (req, res) => {
    const reviews = db.prepare(`
        SELECT r.rating, r.comment, r.created_at, u.nickname
        FROM map_reviews r
        JOIN users u ON r.user_id = u.id
        WHERE r.map_id = ?
        ORDER BY r.created_at DESC
    `).all(req.params.id);
    res.json(reviews);
});

// --- WebSocket (Чат) ---
wss.on('connection', (ws) => {
    console.log('Клиент подключился к чату');

    const history = db.prepare('SELECT nickname, message, created_at FROM chat_messages ORDER BY created_at DESC LIMIT 50').all().reverse();
    ws.send(JSON.stringify({ type: 'history', messages: history }));

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'chat') {
                db.prepare('INSERT INTO chat_messages (user_id, nickname, message) VALUES (?, ?, ?)')
                  .run(data.userId, data.nickname, data.message);

                const msg = { type: 'chat', nickname: data.nickname, message: data.message, timestamp: new Date() };
                wss.clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify(msg));
                    }
                });
            }
        } catch (e) {
            console.error('Ошибка чата:', e);
        }
    });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`MILSIM Server running on http://0.0.0.0:${PORT}`);
});