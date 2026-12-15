const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('./auth');

function createRealtime(server, db) {
    const wss = new WebSocket.Server({ server });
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

    function sendToUser(userId, payload) {
        wss.clients.forEach(client => {
            if (client.readyState === WebSocket.OPEN && client.userId === userId) {
                client.send(JSON.stringify(payload));
            }
        });
    }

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

    return { wss, isUserOnline, sendToUser };
}

module.exports = { createRealtime };
