// 悬浮快捷回复按钮 · SillyTavern 扩展
// 三种布局（网格 / 竖条 / 圆形）+ 可增删自定义按钮 + 点击即发送。

(function () {
    'use strict';

    const MODULE_NAME = 'floating_quick_reply';

    const DEFAULT = Object.freeze({
        buttons: [
            { label: '1', value: '1' },
            { label: '2', value: '2' },
            { label: '3', value: '3' },
            { label: '4', value: '4' },
        ],
        layout: 'grid',          // grid | vertical | circle
        columns: 2,
        opacity: 0.92,
        panelWidth: 130,       // 面板宽度（网格 / 竖条）
        buttonSize: 46,
        fontSize: 18,
        position: { left: null, top: null },
        collapsed: false,
        enabled: true,
    });

    let settings = null;
    let editing = null;          // 设置面板中的临时副本，保存后才写回
    let inited = false;

    /* ---------- 上下文与设置 ---------- */

    function getCtx() {
        if (typeof SillyTavern !== 'undefined' && typeof SillyTavern.getContext === 'function') {
            return SillyTavern.getContext();
        }
        return null;
    }

    function clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function getSettings() {
        const ctx = getCtx();
        const store = ctx && ctx.extensionSettings;
        if (!store) return migrate(clone(DEFAULT));
        if (!store[MODULE_NAME]) {
            store[MODULE_NAME] = clone(DEFAULT);
            ctx.saveSettingsDebounced && ctx.saveSettingsDebounced();
        }
        const s = migrate(store[MODULE_NAME]);
        // 把迁移结果写回，保证升级后结构稳定
        Object.keys(s).forEach((k) => { store[MODULE_NAME][k] = s[k]; });
        return s;
    }

    // 兼容旧版 labels 结构
    function migrate(s) {
        if (!s.buttons || !Array.isArray(s.buttons)) {
            if (Array.isArray(s.labels)) {
                s.buttons = s.labels.map((v) => ({ label: String(v), value: String(v) }));
            } else {
                s.buttons = clone(DEFAULT.buttons);
            }
        }
        s.buttons = s.buttons.map((b) => ({
            label: String(b.label != null ? b.label : ''),
            value: String(b.value != null ? b.value : (b.label != null ? b.label : '')),
        }));
        if (!['grid', 'vertical', 'circle'].includes(s.layout)) s.layout = 'grid';
        Object.keys(DEFAULT).forEach((k) => {
            if (!(k in s)) s[k] = clone(DEFAULT[k]);
        });
        return s;
    }

    function save() {
        const ctx = getCtx();
        if (ctx && ctx.saveSettingsDebounced) ctx.saveSettingsDebounced();
    }

    /* ---------- 发送（含手机键盘抑制） ---------- */

    function sendText(text) {
        const $ = window.jQuery;
        const ta = document.getElementById('send_textarea');
        let origFocus = null;

        // 酒馆点击发送后会 focus 输入框，手机会弹键盘。
        // 这里临时把 focus 换成空函数，并在发送后延迟恢复 + 反复 blur。
        if (ta && typeof ta.focus === 'function') {
            origFocus = ta.focus;
            ta.focus = function () { return ta; };
        }
        const doBlur = () => {
            try {
                if (document.activeElement && document.activeElement !== document.body) {
                    document.activeElement.blur();
                }
                if (ta && typeof ta.blur === 'function') ta.blur();
            } catch (_) {}
        };

        try {
            if ($ && $.fn && $('#send_textarea').length) {
                $('#send_textarea').val(text).trigger('input');
                let btn = $('#send_but');
                if (!btn.length) btn = $('#send_button');
                if (!btn.length) btn = $('[id*="send_but"]').first();
                if (btn.length) btn.trigger('click');
                else $('#send_form').trigger('submit');
            } else if (ta) {
                ta.value = text;
                ta.dispatchEvent(new Event('input', { bubbles: true }));
                const btn = document.getElementById('send_but') || document.getElementById('send_button');
                if (btn) btn.click();
            }
        } finally {
            doBlur();
            setTimeout(() => {
                doBlur();
                if (origFocus && ta) ta.focus = origFocus;
            }, 400);
        }
    }

    /* ---------- DOM 构建 ---------- */

    function el(tag, cls, html) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (html !== undefined) node.innerHTML = html;
        return node;
    }

    function buildPanel() {
        const panel = el('div', 'fqr-panel');
        panel.id = 'fqr-panel';

        const header = el('div', 'fqr-header');
        header.id = 'fqr-header';

        const actions = el('div', 'fqr-head-actions');
        const gear = el('button', 'fqr-ico', '⚙');
        gear.dataset.act = 'settings';
        gear.title = '设置';
        const minus = el('button', 'fqr-ico', '—');
        minus.dataset.act = 'collapse';
        minus.title = '收起';
        actions.appendChild(gear);
        actions.appendChild(minus);
        header.appendChild(actions);
        panel.appendChild(header);

        const grid = el('div', 'fqr-grid');
        grid.id = 'fqr-grid';
        panel.appendChild(grid);

        document.body.appendChild(panel);
        return panel;
    }

    function buildFab() {
        const fab = el('button', 'fqr-fab', '⚡');
        fab.id = 'fqr-fab';
        fab.title = '展开快捷回复';
        document.body.appendChild(fab);
        return fab;
    }

    function sliderRow(labelText, id, min, max, step) {
        const row = el('div', 'fqr-set-row');
        const head = el('div', 'fqr-set-row-head');
        head.appendChild(el('label', '', labelText));
        const val = el('span', 'fqr-set-val');
        val.id = id + '-val';
        head.appendChild(val);
        row.appendChild(head);
        const input = el('input', 'fqr-input');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.id = id;
        row.appendChild(input);
        return row;
    }

    function buildSettings() {
        const box = el('div', 'fqr-settings');
        box.id = 'fqr-settings';
        box.hidden = true;

        box.appendChild(el('div', 'fqr-set-title', '悬浮快捷回复 · 设置'));

        // 布局选择
        const layout = el('div', 'fqr-set-row');
        layout.appendChild(el('label', '', '显示样式'));
        const layoutSel = el('select', 'fqr-input');
        layoutSel.id = 'fqr-layout';
        [['grid', '网格'], ['vertical', '竖条'], ['circle', '圆形']].forEach(([v, t]) => {
            const o = el('option', '', t);
            o.value = v;
            layoutSel.appendChild(o);
        });
        layout.appendChild(layoutSel);
        box.appendChild(layout);

        // 按钮编辑区
        const br = el('div', 'fqr-set-row');
        br.appendChild(el('label', '', '按钮列表（显示文字 / 发送内容）'));
        const list = el('div', 'fqr-btn-list');
        list.id = 'fqr-btn-list';
        br.appendChild(list);
        const addBtn = el('button', 'fqr-btn fqr-add', '＋ 添加按钮');
        addBtn.dataset.act = 'add-btn';
        br.appendChild(addBtn);
        box.appendChild(br);

        const cols = el('div', 'fqr-set-row');
        cols.appendChild(el('label', '', '每行按钮数（网格样式）'));
        const colSel = el('select', 'fqr-input');
        colSel.id = 'fqr-cols';
        [1, 2, 3, 4, 5, 6].forEach((n) => {
            const o = el('option', '', String(n));
            o.value = String(n);
            colSel.appendChild(o);
        });
        cols.appendChild(colSel);
        box.appendChild(cols);

        box.appendChild(sliderRow('面板宽度', 'fqr-width', 60, 320, 2));
        box.appendChild(sliderRow('按钮大小', 'fqr-size', 28, 100, 2));
        box.appendChild(sliderRow('文字大小', 'fqr-font', 10, 40, 1));

        const op = el('div', 'fqr-set-row');
        op.appendChild(el('label', '', '不透明度'));
        const opInput = el('input', 'fqr-input');
        opInput.type = 'range';
        opInput.min = '0.3';
        opInput.max = '1';
        opInput.step = '0.05';
        opInput.id = 'fqr-opacity';
        op.appendChild(opInput);
        box.appendChild(op);

        box.appendChild(el('div', 'fqr-set-hint', '显示文字=按钮上写的；发送内容=点它发出的字。留空则同显示文字。拖动标题栏移动，双击折叠。'));

        const btns = el('div', 'fqr-set-btns');
        const saveBtn = el('button', 'fqr-btn primary', '保存');
        saveBtn.dataset.act = 'save';
        const resetBtn = el('button', 'fqr-btn', '重置位置');
        resetBtn.dataset.act = 'reset-pos';
        const closeBtn = el('button', 'fqr-btn', '关闭');
        closeBtn.dataset.act = 'close-set';
        btns.appendChild(saveBtn);
        btns.appendChild(resetBtn);
        btns.appendChild(closeBtn);
        box.appendChild(btns);

        document.body.appendChild(box);
        return box;
    }

    /* ---------- 渲染 ---------- */

    function renderButtons(panel) {
        const grid = panel.querySelector('#fqr-grid');
        grid.innerHTML = '';
        panel.classList.remove('fqr-grid', 'fqr-vertical', 'fqr-circle');
        panel.classList.add('fqr-' + settings.layout);
        // 网格 / 竖条用面板宽度；圆形由半径决定
        if (settings.layout === 'circle') {
            panel.style.width = '';
        } else {
            panel.style.width = settings.panelWidth + 'px';
        }
        grid.style.gridTemplateColumns = 'repeat(' + settings.columns + ', 1fr)';
        grid.style.width = '';
        grid.style.height = '';

        const list = settings.buttons;
        const n = list.length;

        // 圆形布局：把按钮摆到圆周上
        let radius = 0;
        let cx = 0;
        let cy = 0;
        if (settings.layout === 'circle' && n > 0) {
            const size = settings.buttonSize;
            const minR = n > 1 ? (size / 2) / Math.sin(Math.PI / n) + 4 : size;
            radius = Math.max(minR, size * 1.1);
            const diameter = radius * 2 + size + 8;
            cx = diameter / 2;
            cy = diameter / 2;
            grid.style.width = diameter + 'px';
            grid.style.height = diameter + 'px';
        }

        list.forEach((item, i) => {
            const b = el('button', 'fqr-digit');
            b.textContent = item.label || ' ';
            b.title = '发送：' + (item.value || item.label);
            b.style.height = settings.buttonSize + 'px';
            b.style.minWidth = settings.buttonSize + 'px';
            b.style.fontSize = settings.fontSize + 'px';

            if (settings.layout === 'circle') {
                const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
                const x = cx + radius * Math.cos(angle) - settings.buttonSize / 2;
                const y = cy + radius * Math.sin(angle) - settings.buttonSize / 2;
                b.style.left = x + 'px';
                b.style.top = y + 'px';
            }

            const value = item.value || item.label;
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                sendText(value);
            });
            grid.appendChild(b);
        });
    }

    function applyAppearance(panel, fab) {
        panel.style.opacity = String(settings.opacity);
        if (settings.collapsed) {
            panel.style.display = 'none';
            fab.style.display = 'flex';
        } else {
            panel.style.display = 'flex';
            fab.style.display = 'none';
        }
    }

    function applyPosition(panel, fab) {
        const p = settings.position;
        if (p.left == null || p.top == null) {
            p.left = Math.max(8, window.innerWidth - panel.offsetWidth - 24);
            p.top = Math.max(8, window.innerHeight - panel.offsetHeight - 100);
            save();
        }
        p.left = clamp(p.left, 0, Math.max(0, window.innerWidth - panel.offsetWidth));
        p.top = clamp(p.top, 0, Math.max(0, window.innerHeight - panel.offsetHeight));
        panel.style.left = p.left + 'px';
        panel.style.top = p.top + 'px';
        fab.style.left = p.left + 'px';
        fab.style.top = p.top + 'px';
    }

    function clamp(v, lo, hi) {
        return Math.min(hi, Math.max(lo, v));
    }

    /* ---------- 拖动 ---------- */

    function enableDrag(panel, handle, fab) {
        let dragging = false;
        let offX = 0;
        let offY = 0;

        handle.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.fqr-ico')) return;
            const rect = panel.getBoundingClientRect();
            dragging = true;
            offX = e.clientX - rect.left;
            offY = e.clientY - rect.top;
            handle.setPointerCapture(e.pointerId);
            panel.classList.add('fqr-dragging');
            e.preventDefault();
        });

        handle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const x = clamp(e.clientX - offX, 0, Math.max(0, window.innerWidth - panel.offsetWidth));
            const y = clamp(e.clientY - offY, 0, Math.max(0, window.innerHeight - panel.offsetHeight));
            panel.style.left = x + 'px';
            panel.style.top = y + 'px';
            settings.position.left = x;
            settings.position.top = y;
        });

        const end = (e) => {
            if (!dragging) return;
            dragging = false;
            panel.classList.remove('fqr-dragging');
            try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
            fab.style.left = panel.style.left;
            fab.style.top = panel.style.top;
            save();
        };
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
    }

    /* ---------- 按钮编辑器 ---------- */

    function renderEditor(box) {
        const list = box.querySelector('#fqr-btn-list');
        list.innerHTML = '';
        editing.buttons.forEach((item, i) => {
            const row = el('div', 'fqr-btn-row');
            const label = el('input', 'fqr-input fqr-btn-label');
            label.type = 'text';
            label.value = item.label;
            label.placeholder = '显示';
            label.dataset.index = String(i);
            label.dataset.field = 'label';
            const value = el('input', 'fqr-input fqr-btn-value');
            value.type = 'text';
            value.value = item.value;
            value.placeholder = '发送内容';
            value.dataset.index = String(i);
            value.dataset.field = 'value';
            const del = el('button', 'fqr-btn-del', '×');
            del.dataset.act = 'del-btn';
            del.dataset.index = String(i);
            del.title = '删除';
            row.appendChild(label);
            row.appendChild(value);
            row.appendChild(del);
            list.appendChild(row);
        });
    }

    function syncEditorToEditing(box) {
        const rows = box.querySelectorAll('.fqr-btn-row');
        const arr = [];
        rows.forEach((row) => {
            const label = row.querySelector('.fqr-btn-label').value.trim();
            const value = row.querySelector('.fqr-btn-value').value.trim();
            if (label || value) arr.push({ label: label || value, value: value || label });
        });
        editing.buttons = arr;
    }

    /* ---------- 初始化 ---------- */

    function init() {
        if (inited) return;
        if (document.getElementById('fqr-panel')) return;
        inited = true;

        settings = getSettings();
        if (!settings.enabled) return;

        const panel = buildPanel();
        const fab = buildFab();
        const settingsBox = buildSettings();

        renderButtons(panel);
        applyAppearance(panel, fab);
        applyPosition(panel, fab);
        enableDrag(panel, panel.querySelector('#fqr-header'), fab);

        panel.querySelector('#fqr-header').addEventListener('dblclick', (e) => {
            if (e.target.closest('.fqr-ico')) return;
            settings.collapsed = !settings.collapsed;
            applyAppearance(panel, fab);
            save();
        });

        panel.addEventListener('click', (e) => {
            const act = e.target.dataset && e.target.dataset.act;
            if (act === 'collapse') {
                settings.collapsed = true;
                applyAppearance(panel, fab);
                save();
            } else if (act === 'settings') {
                openSettings(settingsBox);
            }
        });

        fab.addEventListener('click', () => {
            settings.collapsed = false;
            applyAppearance(panel, fab);
            applyPosition(panel, fab);
            save();
        });

        // 滑块实时数值
        settingsBox.addEventListener('input', (e) => {
            const id = e.target.id;
            if (id === 'fqr-width') settingsBox.querySelector('#fqr-width-val').textContent = e.target.value + ' px';
            if (id === 'fqr-size') settingsBox.querySelector('#fqr-size-val').textContent = e.target.value + ' px';
            if (id === 'fqr-font') settingsBox.querySelector('#fqr-font-val').textContent = e.target.value + ' px';
        });

        settingsBox.addEventListener('click', (e) => {
            const act = e.target.dataset && e.target.dataset.act;
            if (!act) return;
            if (act === 'add-btn') {
                syncEditorToEditing(settingsBox);
                editing.buttons.push({ label: String(editing.buttons.length + 1), value: String(editing.buttons.length + 1) });
                renderEditor(settingsBox);
            } else if (act === 'del-btn') {
                syncEditorToEditing(settingsBox);
                const idx = parseInt(e.target.dataset.index, 10);
                if (!isNaN(idx)) editing.buttons.splice(idx, 1);
                renderEditor(settingsBox);
            } else if (act === 'close-set') {
                settingsBox.hidden = true;
            } else if (act === 'reset-pos') {
                settings.position = { left: null, top: null };
                applyPosition(panel, fab);
                settingsBox.hidden = true;
                save();
            } else if (act === 'save') {
                syncEditorToEditing(settingsBox);
                settings.buttons = editing.buttons.length ? editing.buttons : clone(DEFAULT.buttons);
                settings.layout = settingsBox.querySelector('#fqr-layout').value;
                settings.columns = clamp(parseInt(settingsBox.querySelector('#fqr-cols').value, 10) || 2, 1, 6);
                settings.panelWidth = clamp(parseInt(settingsBox.querySelector('#fqr-width').value, 10) || 130, 60, 320);
                settings.buttonSize = clamp(parseInt(settingsBox.querySelector('#fqr-size').value, 10) || 46, 28, 100);
                settings.fontSize = clamp(parseInt(settingsBox.querySelector('#fqr-font').value, 10) || 18, 10, 40);
                settings.opacity = clamp(parseFloat(settingsBox.querySelector('#fqr-opacity').value) || 0.92, 0.3, 1);
                renderButtons(panel);
                applyAppearance(panel, fab);
                applyPosition(panel, fab);
                settingsBox.hidden = true;
                save();
            }
        });

        window.addEventListener('resize', () => applyPosition(panel, fab));
    }

    function openSettings(box) {
        editing = clone(settings);
        box.querySelector('#fqr-layout').value = settings.layout;
        box.querySelector('#fqr-cols').value = String(settings.columns);
        box.querySelector('#fqr-width').value = String(settings.panelWidth);
        box.querySelector('#fqr-width-val').textContent = settings.panelWidth + ' px';
        box.querySelector('#fqr-size').value = String(settings.buttonSize);
        box.querySelector('#fqr-size-val').textContent = settings.buttonSize + ' px';
        box.querySelector('#fqr-font').value = String(settings.fontSize);
        box.querySelector('#fqr-font-val').textContent = settings.fontSize + ' px';
        box.querySelector('#fqr-opacity').value = String(settings.opacity);
        renderEditor(box);
        box.hidden = false;
    }

    function bootstrap() {
        const ctx = getCtx();
        if (ctx && ctx.eventSource && ctx.event_types) {
            ctx.eventSource.on(ctx.event_types.APP_READY, init);
            return;
        }
        let tries = 0;
        const timer = setInterval(() => {
            const c = getCtx();
            tries += 1;
            if (c && c.eventSource && c.event_types) {
                clearInterval(timer);
                c.eventSource.on(c.event_types.APP_READY, init);
            } else if (tries > 100) {
                clearInterval(timer);
                init();
            }
        }, 100);
    }

    bootstrap();
})();
