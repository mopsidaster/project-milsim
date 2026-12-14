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

// --- Онлайн-присутствие ---
const onlineSockets = new Map();

function isUserOnline(userId) {
    return onlineSockets.has(Number(userId));
}

function addOnlineSocket(userId, ws) {
    const id = Number(userId);
    if (!onlineSockets.has(id)) onlineSockets.set(id, new Set());
    onlineSockets.get(id).add(ws);
}

function removeOnlineSocket(userId, ws) {
    const id = Number(userId);
    const sockets = onlineSockets.get(id);
    if (!sockets) return;
    sockets.delete(ws);
    if (sockets.size === 0) onlineSockets.delete(id);
}

function broadcastPresence() {
    const users = Array.from(onlineSockets.keys());
    const payload = JSON.stringify({ type: 'presence', users, count: users.length });
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) client.send(payload);
    });
}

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
    CREATE TABLE IF NOT EXISTS direct_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER,
        receiver_id INTEGER,
        message TEXT,
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(sender_id) REFERENCES users(id),
        FOREIGN KEY(receiver_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON direct_messages(sender_id, receiver_id, created_at);

    DELETE FROM map_reviews
    WHERE id NOT IN (SELECT MAX(id) FROM map_reviews GROUP BY map_id, user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_map_reviews_map_user ON map_reviews(map_id, user_id);
`);

// --- НАСТРОЙКА CORS ---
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

// ИСПРАВЛЕНО: Возвращаем обновленного пользователя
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
    res.json(users.map(u => ({ ...u, online: isUserOnline(u.id) })));
});

app.get('/api/users/:id', auth, (req, res) => {
    const user = db.prepare('SELECT id, nickname, bio, avatar, favorite_faction FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
    res.json({ ...user, online: isUserOnline(user.id) });
});

app.post('/api/friends/add', auth, (req, res) => {
    const { friendId } = req.body;
    if (!friendId) return res.status(400).json({ error: 'Не указан пользователь' });
    if (Number(friendId) === req.userId) return res.status(400).json({ error: 'Нельзя добавить себя' });
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(friendId);
    if (!target) return res.status(404).json({ error: 'Пользователь не найден' });
    try {
        const existing = db.prepare(`
            SELECT id, status FROM friendships
            WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
        `).get(req.userId, friendId, friendId, req.userId);
        if (existing) {
            if (existing.status === 'accepted') return res.status(400).json({ error: 'Вы уже друзья' });
            return res.status(400).json({ error: 'Заявка уже отправлена или ожидает ответа' });
        }
        db.prepare('INSERT INTO friendships (user_id, friend_id) VALUES (?, ?)').run(req.userId, friendId);
        res.json({ message: 'Заявка отправлена' });
    } catch (e) {
        res.status(400).json({ error: 'Не удалось отправить заявку' });
    }
});

app.post('/api/friends/accept', auth, (req, res) => {
    const { friendId } = req.body;
    const info = db.prepare(`
        UPDATE friendships SET status = 'accepted'
        WHERE user_id = ? AND friend_id = ? AND status = 'pending'
    `).run(friendId, req.userId);
    if (info.changes === 0) return res.status(404).json({ error: 'Заявка не найдена' });
    res.json({ message: 'Заявка принята' });
});

app.post('/api/friends/reject', auth, (req, res) => {
    const { friendId } = req.body;
    const info = db.prepare(`
        DELETE FROM friendships
        WHERE user_id = ? AND friend_id = ? AND status = 'pending'
    `).run(friendId, req.userId);
    if (info.changes === 0) return res.status(404).json({ error: 'Заявка не найдена' });
    res.json({ message: 'Заявка отклонена' });
});

app.get('/api/friends', auth, (req, res) => {
    const friends = db.prepare(`
        SELECT u.id, u.nickname, u.avatar, f.status,
               CASE WHEN f.user_id = ? THEN 'outgoing' ELSE 'incoming' END AS direction
        FROM friendships f
        JOIN users u ON u.id = CASE WHEN f.user_id = ? THEN f.friend_id ELSE f.user_id END
        WHERE f.user_id = ? OR f.friend_id = ?
        ORDER BY f.id DESC
    `).all(req.userId, req.userId, req.userId, req.userId);
    res.json(friends.map(f => ({ ...f, online: isUserOnline(f.id) })));
});

app.post('/api/maps/upload', auth, (req, res) => {
    const { name, description, data } = req.body;
    const stmt = db.prepare('INSERT INTO community_maps (author_id, name, description, data) VALUES (?, ?, ?, ?)');
    const info = stmt.run(req.userId, name, description, JSON.stringify(data));
    res.json({ id: info.lastInsertRowid, message: 'Карта загружена' });
});

app.get('/api/maps', auth, (req, res) => {
    const maps = db.prepare(`
        SELECT m.id, m.name, m.description, m.created_at, m.data, u.nickname as author,
               (SELECT AVG(rating) FROM map_reviews WHERE map_id = m.id) as avg_rating
        FROM community_maps m
        JOIN users u ON m.author_id = u.id
    `).all();
    res.json(maps.map(row => {
        let parsed = {};
        try { parsed = JSON.parse(row.data || '{}'); } catch (e) { parsed = {}; }
        const width = Number(parsed.width) || 0;
        const height = Number(parsed.height) || 0;
        const mode = parsed.mode || 'DM';
        let teamSize = parsed.teamSize || (width >= 64 ? 'medium' : 'small');
        if (width >= 64 && teamSize === 'small') teamSize = 'medium';
        return {
            id: row.id,
            name: row.name,
            description: row.description,
            created_at: row.created_at,
            author: row.author,
            avg_rating: row.avg_rating,
            mode,
            width,
            height,
            teamSize
        };
    }));
});

app.get('/api/maps/:id', auth, (req, res) => {
    const map = db.prepare('SELECT * FROM community_maps WHERE id = ?').get(req.params.id);
    if (!map) return res.status(404).json({ error: 'Карта не найдена' });
    map.data = JSON.parse(map.data);
    res.json(map);
});

app.post('/api/maps/:id/review', auth, (req, res) => {
    const existing = db.prepare('SELECT id FROM map_reviews WHERE map_id = ? AND user_id = ?').get(req.params.id, req.userId);
    if (existing) return res.status(400).json({ error: 'Вы уже оставляли отзыв на эту карту' });
    const { rating, comment } = req.body;
    try {
        db.prepare('INSERT INTO map_reviews (map_id, user_id, rating, comment) VALUES (?, ?, ?, ?)')
          .run(req.params.id, req.userId, rating, comment);
        res.json({ message: 'Отзыв добавлен' });
    } catch (e) {
        if (e.code && String(e.code).startsWith('SQLITE_CONSTRAINT')) {
            return res.status(400).json({ error: 'Вы уже оставляли отзыв на эту карту' });
        }
        res.status(500).json({ error: 'Ошибка сервера' });
    }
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

// --- Личные сообщения ---
app.get('/api/messages/conversations', auth, (req, res) => {
    const conversations = db.prepare(`
        SELECT u.id, u.nickname, u.avatar, dm.id AS message_id,
               dm.message AS last_message, dm.created_at AS last_message_at,
               dm.sender_id AS last_sender_id,
               (SELECT COUNT(*) FROM direct_messages unread
                WHERE unread.sender_id = u.id AND unread.receiver_id = ? AND unread.is_read = 0) AS unread
        FROM direct_messages dm
        JOIN users u ON u.id = CASE WHEN dm.sender_id = ? THEN dm.receiver_id ELSE dm.sender_id END
        WHERE dm.id IN (
            SELECT MAX(id) FROM direct_messages
            WHERE sender_id = ? OR receiver_id = ?
            GROUP BY CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END
        )
        ORDER BY dm.id DESC
    `).all(req.userId, req.userId, req.userId, req.userId, req.userId);
    res.json(conversations);
});

app.post('/api/messages/:userId/read', auth, (req, res) => {
    const info = db.prepare(`
        UPDATE direct_messages SET is_read = 1
        WHERE sender_id = ? AND receiver_id = ? AND is_read = 0
    `).run(req.params.userId, req.userId);
    res.json({ message: 'Сообщения прочитаны', changed: info.changes });
});

app.get('/api/messages/:userId', auth, (req, res) => {
    const peer = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.userId);
    if (!peer) return res.status(404).json({ error: 'Пользователь не найден' });
    const messages = db.prepare(`
        SELECT dm.id, dm.sender_id, dm.receiver_id, dm.message, dm.is_read, dm.created_at,
               u.nickname AS sender_nickname, u.avatar AS sender_avatar
        FROM direct_messages dm
        JOIN users u ON u.id = dm.sender_id
        WHERE (dm.sender_id = ? AND dm.receiver_id = ?) OR (dm.sender_id = ? AND dm.receiver_id = ?)
        ORDER BY dm.id ASC
    `).all(req.userId, req.params.userId, req.params.userId, req.userId);
    res.json(messages);
});

app.post('/api/messages/:userId', auth, (req, res) => {
    const peerId = Number(req.params.userId);
    const text = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!text) return res.status(400).json({ error: 'Сообщение не может быть пустым' });
    if (peerId === req.userId) return res.status(400).json({ error: 'Нельзя отправить сообщение самому себе' });
    const peer = db.prepare('SELECT id FROM users WHERE id = ?').get(peerId);
    if (!peer) return res.status(404).json({ error: 'Пользователь не найден' });

    const info = db.prepare('INSERT INTO direct_messages (sender_id, receiver_id, message) VALUES (?, ?, ?)')
      .run(req.userId, peerId, text);
    const sender = db.prepare('SELECT nickname, avatar FROM users WHERE id = ?').get(req.userId);
    const dm = {
        id: info.lastInsertRowid,
        sender_id: req.userId,
        receiver_id: peerId,
        message: text,
        is_read: 0,
        created_at: new Date().toISOString(),
        sender_nickname: sender ? sender.nickname : '',
        sender_avatar: sender ? sender.avatar : 'default.png'
    };

    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN && client.userId === peerId) {
            client.send(JSON.stringify({ type: 'dm', message: dm }));
        }
    });

    res.json({ dm });
});

// --- WebSocket (Чат) ---
wss.on('connection', (ws) => {
    console.log('Клиент подключился к чату');
    const history = db.prepare(`
        SELECT c.nickname, c.message, c.created_at, COALESCE(u.avatar, 'default.png') AS avatar
        FROM chat_messages c
        LEFT JOIN users u ON u.id = c.user_id
        ORDER BY c.created_at DESC
        LIMIT 50
    `).all().reverse();
    ws.send(JSON.stringify({ type: 'history', messages: history }));

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'auth') {
                try {
                    const decoded = jwt.verify(data.token, JWT_SECRET);
                    if (ws.userId && ws.userId !== decoded.id) removeOnlineSocket(ws.userId, ws);
                    ws.userId = decoded.id;
                    addOnlineSocket(ws.userId, ws);
                    ws.send(JSON.stringify({ type: 'auth', ok: true }));
                    broadcastPresence();
                } catch (e) {
                    if (ws.userId) {
                        removeOnlineSocket(ws.userId, ws);
                        ws.userId = null;
                        broadcastPresence();
                    }
                    ws.send(JSON.stringify({ type: 'auth', ok: false }));
                }
                return;
            }
            if (data.type === 'chat') {
                const sender = db.prepare('SELECT nickname, avatar FROM users WHERE id = ?').get(data.userId);
                const nickname = sender ? sender.nickname : data.nickname;
                const avatar = (sender && sender.avatar) ? sender.avatar : 'default.png';

                db.prepare('INSERT INTO chat_messages (user_id, nickname, message) VALUES (?, ?, ?)')
                  .run(data.userId, nickname, data.message);

                const msg = {
                    type: 'chat',
                    nickname: nickname,
                    message: data.message,
                    avatar: avatar,
                    timestamp: new Date()
                };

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

    ws.on('close', () => {
        if (ws.userId) {
            removeOnlineSocket(ws.userId, ws);
            ws.userId = null;
            broadcastPresence();
        }
    });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`MILSIM Server running on http://0.0.0.0:${PORT}`);
});
