const express = require('express');
const http = require('http');
const cors = require('cors');
const fs = require('fs');

const { db } = require('./db');
const { auth, upload } = require('./auth');
const { createRealtime } = require('./realtime');
const createAuthRoutes = require('./routes/auth');
const createUserRoutes = require('./routes/users');
const createMapRoutes = require('./routes/maps');
const createMessageRoutes = require('./routes/messages');

const app = express();
const server = http.createServer(app);
const { wss, isUserOnline, sendToUser } = createRealtime(server, db);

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

// --- REST API ---
app.use(createAuthRoutes({ db, auth, upload }));
app.use(createUserRoutes({ db, auth, isUserOnline }));
app.use(createMapRoutes({ db, auth }));
app.use(createMessageRoutes({ db, auth, sendToUser }));

const PORT = Number(process.env.PORT) || 3000;

if (require.main === module) {
    server.listen(PORT, '0.0.0.0', () => {
        console.log(`MILSIM Server running on http://0.0.0.0:${PORT}`);
    });
}

module.exports = { app, server, db, wss };
