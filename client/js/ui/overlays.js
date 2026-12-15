// Экраны, модальные окна и подтверждения.

Object.assign(UI, {

    showMessage(msg) {
        const consoleBox = document.getElementById('console-log');
        if (!consoleBox) return;
        const el = document.createElement('div');
        el.className = 'console-msg';
        el.textContent = `> ${msg}`;
        consoleBox.appendChild(el);
        setTimeout(() => { el.remove(); }, 3000);
    },

    showModal(title, text, buttons) {
        const modalTitle = document.getElementById('modal-title');
        const modalText = document.getElementById('modal-text');
        const btnContainer = document.getElementById('modal-buttons');
        const modalOverlay = document.getElementById('modal-overlay');

        if(modalTitle) modalTitle.textContent = title;
        if(modalText) modalText.innerHTML = text;
        if(btnContainer) btnContainer.innerHTML = '';

        if(btnContainer && buttons) {
            buttons.forEach(b => {
                const btn = document.createElement('button');
                btn.className = 'menu-btn ' + (b.class || '');
                btn.textContent = b.label;
                btn.onclick = () => { if (b.onClick) b.onClick(); this.hideModal(); };
                btnContainer.appendChild(btn);
            });
        }
        if(modalOverlay) modalOverlay.classList.add('active');
    },

    hideModal() {
        const modalOverlay = document.getElementById('modal-overlay');
        if(modalOverlay) modalOverlay.classList.remove('active');
        this.modalResolver = null;
        const authForm = document.getElementById('auth-form');
        if (authForm) authForm.style.display = 'none';
        const modalButtons = document.getElementById('modal-buttons');
        if (modalButtons) modalButtons.style.display = 'flex';
    },

    showConfirm(title, text) {
        return new Promise((resolve) => {
            this.modalResolver = resolve;
            this.showModal(title, text, [
                { label: 'Да', class: 'modal-btn-danger', onClick: () => resolve(true) },
                { label: 'Отмена', class: 'secondary', onClick: () => resolve(false) }
            ]);
        });
    },

    showScreen(key) {
        Object.values(this.screens).forEach(s => {
            if (s) s.classList.remove('active');
        });
        if (this.screens[key]) this.screens[key].classList.add('active');
        this.currentScreen = key;
    },

    _bindOverlayEvents() {
        const modalOverlay = document.getElementById('modal-overlay');
        if(modalOverlay) {
            modalOverlay.addEventListener('click', (e) => {
                if (e.target.id === 'modal-overlay' && this.modalResolver) {
                    this.modalResolver(false);
                    this.hideModal();
                }
            });
        }
    }
});
