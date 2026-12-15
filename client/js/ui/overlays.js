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

    showAlert(title, text) {
        this.showModal(title, text, [{ label: 'ОК' }]);
    },

    showModal(title, text, buttons) {
        const modalTitle = document.getElementById('modal-title');
        const modalText = document.getElementById('modal-text');
        const btnContainer = document.getElementById('modal-buttons');
        const modalOverlay = document.getElementById('modal-overlay');
        const authForm = document.getElementById('auth-form');

        this.modalResolver = null;
        this.modalCancelValue = null;
        if(modalTitle) modalTitle.textContent = title;
        if(modalText) modalText.innerHTML = text;
        if(authForm) authForm.style.display = 'none';
        if(btnContainer) {
            btnContainer.innerHTML = '';
            btnContainer.style.display = 'flex';
        }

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

    // Модальная форма в стиле сайта. Возвращает Promise со значениями полей или null.
    showFormModal(options = {}) {
        return new Promise((resolve) => {
            const modalTitle = document.getElementById('modal-title');
            const modalText = document.getElementById('modal-text');
            const btnContainer = document.getElementById('modal-buttons');
            const modalOverlay = document.getElementById('modal-overlay');
            const authForm = document.getElementById('auth-form');
            if (!modalTitle || !modalText || !btnContainer || !modalOverlay) {
                resolve(null);
                return;
            }

            if (authForm) authForm.style.display = 'none';
            modalTitle.textContent = options.title || '';
            modalText.innerHTML = '';
            if (options.text) {
                const description = document.createElement('div');
                description.className = 'modal-description';
                description.textContent = options.text;
                modalText.appendChild(description);
            }

            const form = document.createElement('div');
            form.className = 'modal-form';
            const refs = {};
            (options.fields || []).forEach(field => {
                const label = document.createElement('label');
                label.className = 'modal-field';
                const caption = document.createElement('span');
                caption.textContent = field.label || '';
                label.appendChild(caption);

                let input;
                if (field.type === 'select') {
                    input = document.createElement('select');
                    (field.options || []).forEach(opt => {
                        const option = document.createElement('option');
                        option.value = opt.value;
                        option.textContent = opt.label;
                        input.appendChild(option);
                    });
                    if (field.value != null) input.value = String(field.value);
                } else if (field.type === 'textarea') {
                    input = document.createElement('textarea');
                    input.rows = field.rows || 4;
                    input.value = field.value != null ? String(field.value) : '';
                } else {
                    input = document.createElement('input');
                    input.type = field.type || 'text';
                    if (field.min != null) input.min = field.min;
                    if (field.max != null) input.max = field.max;
                    if (field.step != null) input.step = field.step;
                    if (field.placeholder) input.placeholder = field.placeholder;
                    if (field.maxLength) input.maxLength = field.maxLength;
                    input.value = field.value != null ? String(field.value) : '';
                }
                if (field.name) input.name = field.name;
                label.appendChild(input);
                if (field.hint) {
                    const hint = document.createElement('span');
                    hint.className = 'modal-hint';
                    hint.textContent = field.hint;
                    label.appendChild(hint);
                }
                form.appendChild(label);
                if (field.name) refs[field.name] = input;
            });
            modalText.appendChild(form);

            const errorEl = document.createElement('div');
            errorEl.className = 'modal-error';
            modalText.appendChild(errorEl);

            btnContainer.innerHTML = '';
            btnContainer.style.display = 'flex';
            const okBtn = document.createElement('button');
            okBtn.type = 'button';
            okBtn.className = 'menu-btn';
            okBtn.textContent = options.okLabel || 'ОК';
            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'menu-btn secondary';
            cancelBtn.textContent = options.cancelLabel || 'Отмена';
            btnContainer.appendChild(okBtn);
            if (options.allowCancel !== false) btnContainer.appendChild(cancelBtn);

            let settled = false;
            const finish = (value) => {
                if (settled) return;
                settled = true;
                this.modalResolver = null;
                this.modalCancelValue = null;
                this.hideModal();
                resolve(value);
            };
            this.modalCancelValue = null;
            this.modalResolver = finish;

            const submit = () => {
                const values = {};
                Object.entries(refs).forEach(([name, input]) => { values[name] = input.value; });
                const error = typeof options.validate === 'function' ? options.validate(values) : null;
                if (error) {
                    errorEl.textContent = error;
                    const first = Object.values(refs)[0];
                    if (first) first.focus();
                    return;
                }
                finish(values);
            };
            okBtn.onclick = submit;
            if (options.allowCancel !== false) cancelBtn.onclick = () => finish(null);
            form.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && e.target && e.target.tagName !== 'TEXTAREA') {
                    e.preventDefault();
                    submit();
                }
            });

            modalOverlay.classList.add('active');
            setTimeout(() => {
                const first = Object.values(refs)[0];
                if (first) first.focus();
            }, 0);
        });
    },

    hideModal() {
        const modalOverlay = document.getElementById('modal-overlay');
        if(modalOverlay) modalOverlay.classList.remove('active');
        this.modalResolver = null;
        this.modalCancelValue = null;
        const authForm = document.getElementById('auth-form');
        if (authForm) authForm.style.display = 'none';
        const modalButtons = document.getElementById('modal-buttons');
        if (modalButtons) modalButtons.style.display = 'flex';
    },

    showConfirm(title, text) {
        return new Promise((resolve) => {
            this.showModal(title, text, [
                { label: 'Да', class: 'modal-btn-danger', onClick: () => resolve(true) },
                { label: 'Отмена', class: 'secondary', onClick: () => resolve(false) }
            ]);
            this.modalCancelValue = false;
            this.modalResolver = resolve;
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
                    const resolver = this.modalResolver;
                    this.modalResolver = null;
                    resolver(this.modalCancelValue === undefined ? false : this.modalCancelValue);
                    this.hideModal();
                }
            });
        }
        if (!this._escapeBound) {
            this._escapeBound = true;
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape') return;
                const overlay = document.getElementById('modal-overlay');
                if (!overlay || !overlay.classList.contains('active')) return;
                e.preventDefault();
                if (this.modalResolver) {
                    const resolver = this.modalResolver;
                    this.modalResolver = null;
                    resolver(this.modalCancelValue === undefined ? false : this.modalCancelValue);
                }
                this.hideModal();
            });
        }
    }
});
