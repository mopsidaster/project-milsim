// Общий чат.

Object.assign(UI, {

    // ИСПРАВЛЕНО: Рендеринг аватара и времени (принимает 4 аргумента)
    appendChatMessage(nickname, message, time, avatar) {
        const chatBox = document.getElementById('chat-messages');
        if (!chatBox) return;
        const el = document.createElement('div');
        el.className = 'chat-msg';

        // Формируем URL аватарки
        // ИСПРАВЛЕНО: Используем def-av.png
        const avatarUrl = (avatar && avatar !== 'default.png')
            ? `http://${window.location.hostname}:3000/uploads/${avatar}`
            : 'assets/def-av.png';

        // Форматируем время
        const timeStr = time ? new Date(time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : '';

        el.innerHTML = `
            <img src="${avatarUrl}" alt="avatar">
            <div class="msg-content">
                <strong onclick="window.currentUI.showUserProfileByName('${nickname}')">${nickname}</strong>: ${message}
                <span class="msg-time">${timeStr}</span>
            </div>
        `;
        chatBox.appendChild(el);
        chatBox.scrollTop = chatBox.scrollHeight;
    },

    _bindChatEvents() {
        // --- Чат ---
        const chatSendBtn = document.getElementById('chat-send-btn');
        if(chatSendBtn) {
            chatSendBtn.addEventListener('click', () => {
                const input = document.getElementById('chat-input');
                if (input && input.value.trim() && API.user) {
                    API.sendChatMessage(input.value.trim());
                    input.value = '';
                }
            });
        }

        const chatInput = document.getElementById('chat-input');
        if(chatInput) {
            chatInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    const btn = document.getElementById('chat-send-btn');
                    if(btn) btn.click();
                }
            });
        }
    }
});
