// 悬浮快捷回复按钮 · SillyTavern 扩展
// 点击数字即快速回复，面板可拖动 / 折叠 / 自定义标签 / 调节大小。

(function () {
    'use strict';

    const MODULE_NAME = 'floating_quick_reply';

    const DEFAULT = Object.freeze({
        labels: ['1', '2', '3', '4'],
        columns: 2,
        opacity: 0.92,
        buttonSize: 46,        // 按钮边长（px）
        fontSize: 18,          // 按钮字号（px）
        position: { left: null, top: null },
        collapsed: false,
        enabled: true,
    });

    let settings = null;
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
        if (!store) return clone(DEFAULT);
        if (!store[MODULE_NAME]) {
            store[MODULE_NAME] = clone(DEFAULT);
            ctx.saveSettingsDebounced && ctx.saveSettingsDebounced();
        }
        const s = store[MODULE_NAME];
        Object.keys(DEFAULT).forEach((k) => {
            if (!(k in s)) s[k] = clone(DEFAULT[k]);
        });
        return s;
    }

    function save() {
        const ctx = getCtx();
        if (ctx && ctx.saveSettingsDebounced) ctx.saveSettingsDebounced();
    }

    /* ---------- 发送 ---------- */

    function sendText(text) {
        const $ = window.jQuery;
        if ($ && $.fn && $('#send_textarea').length) {
            $('#send_textarea').val(text).trigger('input');
            // 官方发送按钮 id 为 #send_but；兼容其它版本别名
            let btn = $('#send_but');
            if (!btn.length) btn = $('#send_button');
            if (!btn.length) btn = $('[id*="send_but"]').first();
            if (btn.length) {
                btn.trigger('click');
            } else {
                $('#send_form').trigger('submit');
            }
            return;
        }
        // 无 jQuery 兜底
        const ta = document.getElementById('send_textarea');
        if (!ta) return;
        ta.value = text;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const btn = document.getElementById('send_but') || document.getElementById('send_button');
        if (btn) btn.click();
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
        header.appendChild(el('span', 'fqr-title', '快捷回复'));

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

        const labels = el('div', 'fqr-set-row');
        labels.appendChild(el('label', '', '按钮文字（用逗号分隔）'));
        const labelsInput = el('input', 'fqr-input');
        labelsInput.type = 'text';
        labelsInput.id = 'fqr-labels';
        labelsInput.placeholder = '1,2,3,4';
        labels.appendChild(labelsInput);
        box.appendChild(labels);

        const cols = el('div', 'fqr-set-row');
        cols.appendChild(el('label', '', '每行按钮数'));
        const colSel = el('select', 'fqr-input');
        colSel.id = 'fqr-cols';
        [1, 2, 3, 4, 5, 6].forEach((n) => {
            const o = el('option', '', String(n));
            o.value = String(n);
            colSel.appendChild(o);
        });
        cols.appendChild(colSel);
        box.appendChild(cols);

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

        const hint = el('div', 'fqr-set-hint', '点数字 = 立即发送 · 拖动标题栏移动 · 双击标题栏折叠');
        box.appendChild(hint);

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
        grid.style.gridTemplateColumns = 'repeat(' + settings.columns + ', 1fr)';
        settings.labels.forEach((label) => {
            const b = el('button', 'fqr-digit', escapeHtml(label));
            b.style.height = settings.buttonSize + 'px';
            b.style.minWidth = settings.buttonSize + 'px';
            b.style.fontSize = settings.fontSize + 'px';
            b.addEventListener('click', (e) => {
                e.stopPropagation();
                sendText(label);
            });
            grid.appendChild(b);
        });
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[c]));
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

        // 标题栏双击折叠
        panel.querySelector('#fqr-header').addEventListener('dblclick', (e) => {
            if (e.target.closest('.fqr-ico')) return;
            settings.collapsed = !settings.collapsed;
            applyAppearance(panel, fab);
            save();
        });

        // 面板上的按钮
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

        // 展开按钮
        fab.addEventListener('click', () => {
            settings.collapsed = false;
            applyAppearance(panel, fab);
            applyPosition(panel, fab);
            save();
        });

        // 设置面板：滑块实时显示数值
        settingsBox.addEventListener('input', (e) => {
            const id = e.target.id;
            if (id === 'fqr-size') settingsBox.querySelector('#fqr-size-val').textContent = e.target.value + ' px';
            if (id === 'fqr-font') settingsBox.querySelector('#fqr-font-val').textContent = e.target.value + ' px';
        });

        // 设置面板按钮
        settingsBox.addEventListener('click', (e) => {
            const act = e.target.dataset && e.target.dataset.act;
            if (!act) return;
            if (act === 'close-set') {
                settingsBox.hidden = true;
            } else if (act === 'reset-pos') {
                settings.position = { left: null, top: null };
                applyPosition(panel, fab);
                settingsBox.hidden = true;
                save();
            } else if (act === 'save') {
                const raw = settingsBox.querySelector('#fqr-labels').value;
                const labels = raw.split(',').map((s) => s.trim()).filter((s) => s.length);
                if (labels.length) settings.labels = labels.slice(0, 12);
                settings.columns = clamp(parseInt(settingsBox.querySelector('#fqr-cols').value, 10) || 2, 1, 6);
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
        box.querySelector('#fqr-labels').value = settings.labels.join(',');
        box.querySelector('#fqr-cols').value = String(settings.columns);
        box.querySelector('#fqr-size').value = String(settings.buttonSize);
        box.querySelector('#fqr-size-val').textContent = settings.buttonSize + ' px';
        box.querySelector('#fqr-font').value = String(settings.fontSize);
        box.querySelector('#fqr-font-val').textContent = settings.fontSize + ' px';
        box.querySelector('#fqr-opacity').value = String(settings.opacity);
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
