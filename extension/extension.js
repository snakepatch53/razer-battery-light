// SPDX-License-Identifier: GPL-2.0-or-later
// Razer Battery & Light — top-bar battery readout and scroll-wheel light control
// for Razer mice (USB dongle/cable or Bluetooth).
// All HID work is done by the razer-hid helper (/usr/bin or /usr/local/bin); settings live in
// ~/.config/razer-hid/config.json.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const HELPER_CANDIDATES = ['/usr/bin/razer-hid', '/usr/local/bin/razer-hid'];
const HELPER = HELPER_CANDIDATES.find(path => GLib.file_test(path, GLib.FileTest.IS_EXECUTABLE)) ||
    '/usr/local/bin/razer-hid';
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'razer-hid']);
const CONFIG_PATH = GLib.build_filenamev([CONFIG_DIR, 'config.json']);
const PRESENCE_POLL_SECONDS = 5;

const DEFAULTS = {
    light: 'off',
    enforce_on_wake: true,
    on_effect: 'static',
    on_color: [255, 255, 255],
    on_brightness: 128,
    refresh_seconds: 300,
    low_battery_threshold: 20,
    show_percent: true,
};

const REFRESH_OPTIONS = [
    {label: 'Desactivada', value: 0},
    {label: '1 min', value: 60},
    {label: '2 min', value: 120},
    {label: '5 min', value: 300},
    {label: '10 min', value: 600},
    {label: '15 min', value: 900},
    {label: '30 min', value: 1800},
    {label: '60 min', value: 3600},
];

const LOW_BATTERY_OPTIONS = [
    {label: 'Desactivado', value: 0},
    {label: '10 %', value: 10},
    {label: '15 %', value: 15},
    {label: '20 %', value: 20},
    {label: '30 %', value: 30},
];

const EFFECT_OPTIONS = [
    {label: 'Spectrum', value: 'spectrum'},
    {label: 'Estática', value: 'static'},
];

const COLOR_OPTIONS = [
    {label: 'Blanco', value: [255, 255, 255]},
    {label: 'Rojo', value: [255, 60, 60]},
    {label: 'Verde', value: [60, 220, 90]},
    {label: 'Azul', value: [70, 120, 255]},
    {label: 'Cian', value: [0, 220, 220]},
    {label: 'Magenta', value: [230, 60, 220]},
    {label: 'Amarillo', value: [255, 220, 60]},
    {label: 'Naranja', value: [255, 140, 40]},
];

const BRIGHTNESS_OPTIONS = [
    {label: '25 %', value: 64},
    {label: '50 %', value: 128},
    {label: '75 %', value: 191},
    {label: '100 %', value: 255},
];

function clampInt(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n))
        return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
}

function iconForBattery(level) {
    if (level == null)
        return 'battery-missing-symbolic';
    if (level >= 80)
        return 'battery-full-symbolic';
    if (level >= 40)
        return 'battery-good-symbolic';
    if (level >= 20)
        return 'battery-low-symbolic';
    if (level >= 10)
        return 'battery-caution-symbolic';
    return 'battery-empty-symbolic';
}

export default class RazerBatteryExtension extends Extension {
    enable() {
        this._config = this._loadConfig();
        this._battery = null;
        this._lastUpdate = null;
        this._lowNotified = false;
        this._uiSyncing = false;
        this._syncFns = [];
        this._timerId = null;
        this._presenceTimerId = null;
        this._positionRetryId = null;
        this._sessionModeId = null;
        this._watchProc = null;
        this._colorSub = null;
        this._brightSub = null;
        this._refreshButton = null;
        this._deviceItems = [];
        this._present = null;
        this._presenceSeq = 0;

        this._loadStylesheet();

        this._indicator = new PanelMenu.Button(0.0, 'Batería del ratón Razer', false);
        this._indicator.add_style_class_name('razer-panel-button');
        const box = new St.BoxLayout({
            style_class: 'panel-status-menu-box razer-panel-box',
        });
        this._mouseIcon = new St.Icon({
            icon_name: 'input-mouse-symbolic',
            style_class: 'system-status-icon razer-mouse-icon',
        });
        this._mouseIcon.opacity = 190;
        this._panelIcon = new St.Icon({style_class: 'system-status-icon'});
        this._panelLabel = new St.Label({
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'razer-panel-label',
        });
        box.add_child(this._mouseIcon);
        box.add_child(this._panelIcon);
        box.add_child(this._panelLabel);
        this._indicator.add_child(box);

        this._menu = this._indicator.menu;
        this._buildMenu();
        this._menu.connect('open-state-changed', (_menu, open) => {
            if (open) {
                this._updateTimeLabel();
                this._refresh();
            }
        });
        Main.panel.addToStatusArea(this.uuid, this._indicator, 0, 'right');
        this._schedulePositioning();

        this._updatePresence();
        this._presenceTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,
            PRESENCE_POLL_SECONDS, () => {
                this._updatePresence();
                return GLib.SOURCE_CONTINUE;
            });
        this._setupTimer();
    }

    disable() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        if (this._presenceTimerId) {
            GLib.source_remove(this._presenceTimerId);
            this._presenceTimerId = null;
        }
        if (this._positionRetryId) {
            GLib.source_remove(this._positionRetryId);
            this._positionRetryId = null;
        }
        if (this._sessionModeId) {
            Main.sessionMode.disconnect(this._sessionModeId);
            this._sessionModeId = null;
        }
        this._stopWatcher();
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
        this._menu = null;
        this._mouseIcon = null;
        this._panelIcon = null;
        this._panelLabel = null;
        this._rowMouseIcon = null;
        this._rowIcon = null;
        this._rowValue = null;
        this._rowTime = null;
        this._colorSub = null;
        this._brightSub = null;
        this._refreshButton = null;
        this._deviceItems = [];
        this._syncFns = [];
        this._unloadStylesheet();
        this._config = null;
    }

    // ------------------------------------------------------------------ config

    _loadConfig() {
        const cfg = {...DEFAULTS};
        try {
            const [ok, bytes] = GLib.file_get_contents(CONFIG_PATH);
            if (ok) {
                const data = JSON.parse(new TextDecoder('utf-8').decode(bytes));
                if (data && typeof data === 'object') {
                    for (const key of Object.keys(DEFAULTS)) {
                        if (key in data)
                            cfg[key] = data[key];
                    }
                }
            }
        } catch (e) {
            // first run or unreadable/invalid file: keep defaults
        }
        return this._sanitizeConfig(cfg);
    }

    _sanitizeConfig(cfg) {
        cfg.light = cfg.light === 'on' ? 'on' : 'off';
        cfg.on_effect = cfg.on_effect === 'spectrum' ? 'spectrum' : 'static';
        cfg.on_brightness = clampInt(cfg.on_brightness, 1, 255, DEFAULTS.on_brightness);
        cfg.refresh_seconds = clampInt(cfg.refresh_seconds, 0, 86400, DEFAULTS.refresh_seconds);
        cfg.low_battery_threshold = clampInt(cfg.low_battery_threshold, 0, 100, DEFAULTS.low_battery_threshold);
        cfg.enforce_on_wake = cfg.enforce_on_wake !== false;
        cfg.show_percent = cfg.show_percent !== false;
        const color = Array.isArray(cfg.on_color) && cfg.on_color.length === 3
            ? cfg.on_color.map(v => clampInt(v, 0, 255, 255))
            : DEFAULTS.on_color;
        cfg.on_color = color;
        return cfg;
    }

    _saveConfig() {
        try {
            GLib.mkdir_with_parents(CONFIG_DIR, 0o755);
            const ok = GLib.file_set_contents(CONFIG_PATH,
                `${JSON.stringify(this._config, null, 2)}\n`);
            if (!ok)
                console.warn('razer-battery: could not save config');
        } catch (e) {
            console.warn(`razer-battery: could not save config: ${e}`);
        }
    }

    // ---------------------------------------------------------------- stylesheet

    _loadStylesheet() {
        this._theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        this._stylesheet = this.dir.get_child('stylesheet.css');
        try {
            this._theme.load_stylesheet(this._stylesheet);
        } catch (e) {
            console.warn(`razer-battery: could not load stylesheet: ${e}`);
        }
    }

    _unloadStylesheet() {
        try {
            if (this._theme && this._stylesheet)
                this._theme.unload_stylesheet(this._stylesheet);
        } catch (e) {
            // ignore
        }
        this._theme = null;
        this._stylesheet = null;
    }

    // -------------------------------------------------------------- panel/device

    _schedulePositioning() {
        this._positionIndicator();
        // quickSettings and system indicators may be (re)built after us
        this._sessionModeId = Main.sessionMode.connect('updated', () => {
            this._positionIndicator();
        });
        this._positionRetryId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            this._positionRetryId = null;
            this._positionIndicator();
            return GLib.SOURCE_REMOVE;
        });
    }

    _positionIndicator() {
        if (!this._indicator)
            return;
        const container = this._indicator.container;
        const rightBox = container ? container.get_parent() : null;
        const quickSettings = Main.panel.statusArea
            ? Main.panel.statusArea.quickSettings : null;
        const qsContainer = quickSettings ? quickSettings.container : null;
        if (!rightBox || !qsContainer || qsContainer.get_parent() !== rightBox)
            return;
        const children = rightBox.get_children();
        const qsIndex = children.indexOf(qsContainer);
        const ourIndex = children.indexOf(container);
        if (qsIndex < 0 || ourIndex < 0 || ourIndex === qsIndex - 1)
            return;
        // Moving the child shifts the list, so adjust the target accordingly:
        // leave our indicator immediately before quick settings.
        const target = ourIndex < qsIndex ? qsIndex - 1 : qsIndex;
        rightBox.set_child_at_index(container, target);
    }

    _updatePresence() {
        if (!this._indicator)
            return;
        const seq = ++this._presenceSeq;
        this._runHelper(['present'], out => {
            if (seq !== this._presenceSeq || !this._indicator)
                return;
            this._applyPresence(!!out && out.trim() === '1');
        });
    }

    _applyPresence(present) {
        if (!this._indicator)
            return;
        if (present === this._present) {
            this._syncSensitivity();
            return;
        }
        this._present = present;
        this._positionIndicator();
        if (present) {
            this._ensureWatcher();
            this._applyLight();
            this._refresh();
        } else {
            this._battery = null;
            this._lastUpdate = null;
            this._lowNotified = false;
        }
        this._updateBatteryUI();
        this._syncSensitivity();
    }

    _syncSensitivity() {
        if (!this._indicator)
            return;
        const connected = this._present !== false;
        for (const item of this._deviceItems || []) {
            if (item && typeof item.setSensitive === 'function')
                item.setSensitive(connected);
        }
        if (this._refreshButton) {
            try {
                if (connected)
                    this._refreshButton.show();
                else
                    this._refreshButton.hide();
            } catch (e) {
                // menu already gone
            }
        }
    }

    // ----------------------------------------------------------------- menu UI

    _buildMenu() {
        this._syncFns = [];
        this._menu.removeAll();

        // Battery row: [icon] 75 % · hace 2 min            [refresh icon button]
        const row = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'razer-battery-row',
        });
        this._rowMouseIcon = new St.Icon({
            icon_name: 'input-mouse-symbolic',
            style_class: 'popup-menu-icon',
        });
        this._rowIcon = new St.Icon({style_class: 'popup-menu-icon'});
        this._rowValue = new St.Label({
            text: '—',
            style_class: 'razer-battery-value',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._rowTime = new St.Label({
            text: '',
            style_class: 'razer-battery-time',
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
        });
        const refreshButton = new St.Button({
            style_class: 'razer-refresh-button',
            reactive: true,
            can_focus: true,
            track_hover: true,
            accessible_name: 'Actualizar batería',
            child: new St.Icon({
                icon_name: 'view-refresh-symbolic',
                style_class: 'popup-menu-icon',
            }),
        });
        refreshButton.connect('clicked', () => this._refresh());
        this._refreshButton = refreshButton;
        this._deviceItems = [];
        row.add_child(this._rowMouseIcon);
        row.add_child(this._rowIcon);
        row.add_child(this._rowValue);
        row.add_child(this._rowTime);
        row.add_child(refreshButton);
        this._menu.addMenuItem(row);
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._addSectionLabel('BATERÍA');
        this._addSubmenu('preferences-system-time-symbolic', 'Actualización automática',
            REFRESH_OPTIONS,
            () => this._config.refresh_seconds,
            value => {
                this._config.refresh_seconds = value;
            });
        this._addSubmenu('dialog-warning-symbolic', 'Aviso de batería baja',
            LOW_BATTERY_OPTIONS,
            () => this._config.low_battery_threshold,
            value => {
                this._config.low_battery_threshold = value;
                this._lowNotified = false;
            });
        this._addSwitch('input-mouse-symbolic', 'Mostrar % en la barra',
            () => this._config.show_percent,
            state => {
                this._config.show_percent = state;
            });

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._addSectionLabel('LUZ DE LA RUEDA');
        this._deviceItems.push(this._addSwitch('weather-clear-symbolic', 'Luz de la rueda',
            () => this._config.light === 'on',
            state => {
                this._config.light = state ? 'on' : 'off';
            }));
        this._deviceItems.push(this._addSubmenu('emblem-favorite-symbolic', 'Efecto al encender',
            EFFECT_OPTIONS,
            () => this._config.on_effect,
            value => {
                this._config.on_effect = value;
            }));
        this._colorSub = this._addSubmenu('color-select-symbolic', 'Color',
            COLOR_OPTIONS,
            () => this._config.on_color,
            value => {
                this._config.on_color = value.slice();
                this._config.on_effect = 'static';
            });
        this._deviceItems.push(this._colorSub);
        this._brightSub = this._addSubmenu('display-brightness-symbolic', 'Brillo',
            BRIGHTNESS_OPTIONS,
            () => this._config.on_brightness,
            value => {
                this._config.on_brightness = value;
                this._config.on_effect = 'static';
            });
        this._deviceItems.push(this._brightSub);
        this._addSwitch('emblem-synchronizing-symbolic', 'Mantener al despertar',
            () => this._config.enforce_on_wake,
            state => {
                this._config.enforce_on_wake = state;
            });

        this._syncMenu();
        this._syncSensitivity();
    }

    _addSectionLabel(title) {
        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'razer-section',
        });
        item.add_child(new St.Label({
            text: title,
            style_class: 'razer-section-label',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        this._menu.addMenuItem(item);
    }

    _addSubmenu(iconName, title, options, getValue, onSelect) {
        const sub = new PopupMenu.PopupSubMenuMenuItem(title, true);
        if (sub.icon)
            sub.icon.icon_name = iconName;

        const entries = [];
        for (const opt of options) {
            const item = new PopupMenu.PopupMenuItem(opt.label);
            item.connect('activate', () => {
                if (this._uiSyncing)
                    return;
                onSelect(opt.value);
                this._afterConfigChange();
            });
            sub.menu.addMenuItem(item);
            entries.push({item, value: opt.value});
        }
        this._menu.addMenuItem(sub);

        this._syncFns.push(() => {
            const current = getValue();
            for (const {item, value} of entries) {
                const active = Array.isArray(value) && Array.isArray(current)
                    ? value.length === current.length && value.every((v, i) => v === current[i])
                    : value === current;
                item.setOrnament(active ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            }
        });
        return sub;
    }

    _addSwitch(iconName, title, getValue, onToggle) {
        const item = new PopupMenu.PopupSwitchMenuItem(title, false);
        item.insert_child_at_index(new St.Icon({
            icon_name: iconName,
            style_class: 'popup-menu-icon',
        }), 1);
        item.connect('toggled', (_item, state) => {
            if (this._uiSyncing)
                return;
            onToggle(state);
            this._afterConfigChange();
        });
        this._menu.addMenuItem(item);

        this._syncFns.push(() => {
            const value = !!getValue();
            if (item.state !== value)
                item.state = value;
        });
        return item;
    }

    _syncMenu() {
        this._uiSyncing = true;
        try {
            for (const fn of this._syncFns)
                fn();
            const dim = this._config.on_effect === 'static' ? 255 : 110;
            if (this._colorSub)
                this._colorSub.opacity = dim;
            if (this._brightSub)
                this._brightSub.opacity = dim;
        } finally {
            this._uiSyncing = false;
        }
    }

    _afterConfigChange() {
        this._saveConfig();
        this._syncMenu();
        this._setupTimer();
        this._updateBatteryUI();
        this._applyLight();
    }

    // ------------------------------------------------------------------ helper

    _runHelper(args, callback) {
        let proc;
        try {
            proc = Gio.Subprocess.new([HELPER, ...args],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            console.warn(`razer-battery: could not run helper: ${e}`);
            callback(null);
            return;
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            let out = null;
            try {
                [, out] = p.communicate_utf8_finish(res);
            } catch (e) {
                out = null;
            }
            callback(out);
        });
    }

    _applyLight() {
        const desired = this._config.light === 'on' ? 'on' : 'off';
        this._runHelper(['light', desired], () => this._refresh());
    }

    _startWatcher() {
        try {
            this._watchProc = Gio.Subprocess.new([HELPER, 'watch'],
                Gio.SubprocessFlags.STDIN_PIPE |
                Gio.SubprocessFlags.STDOUT_SILENCE |
                Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            console.warn(`razer-battery: could not start watcher: ${e}`);
            this._watchProc = null;
        }
    }

    _ensureWatcher() {
        if (this._watchProc) {
            try {
                if (this._watchProc.get_if_exited())
                    this._watchProc = null;
            } catch (e) {
                this._watchProc = null;
            }
        }
        if (!this._watchProc)
            this._startWatcher();
    }

    _stopWatcher() {
        if (this._watchProc) {
            try {
                this._watchProc.force_exit();
            } catch (e) {
                // already gone
            }
            this._watchProc = null;
        }
    }

    // ---------------------------------------------------------------- battery

    _refresh() {
        this._runHelper(['state'], out => {
            let state = null;
            if (out) {
                try {
                    state = JSON.parse(out.trim());
                } catch (e) {
                    state = null;
                }
            }
            this._updateFromState(state);
        });
    }

    _updateFromState(state) {
        if (state && typeof state.name === 'string' && state.name && this._present === false) {
            this._present = true;
            this._syncSensitivity();
        }
        const fresh = state && typeof state.battery === 'number' ? state.battery : null;
        if (fresh != null) {
            this._battery = fresh;
            this._lastUpdate = GLib.DateTime.new_now_local();
            this._checkLowBattery();
        }
        if (state && typeof state.name === 'string' && state.name && this._indicator) {
            const level = this._battery != null ? `${this._battery} %` : 'batería';
            this._indicator.accessible_name = `${state.name}: ${level}`;
        }
        this._updateBatteryUI();
        this._ensureWatcher();
    }

    _updateBatteryUI() {
        if (!this._panelIcon)
            return;
        if (this._present === false) {
            const offIcon = 'network-offline-symbolic';
            this._panelIcon.icon_name = offIcon;
            if (this._rowIcon)
                this._rowIcon.icon_name = offIcon;
            if (this._rowValue) {
                this._rowValue.text = 'Desconectado';
                this._rowValue.remove_style_class_name('razer-battery-value');
            }
            this._panelLabel.hide();
            this._mouseIcon.opacity = 110;
            this._panelIcon.opacity = 110;
            this._indicator.accessible_name = 'Ratón Razer desconectado';
            if (this._rowTime)
                this._rowTime.text = '';
            return;
        }
        this._mouseIcon.opacity = 190;
        this._panelIcon.opacity = 255;
        if (this._rowValue && !this._rowValue.has_style_class_name('razer-battery-value'))
            this._rowValue.add_style_class_name('razer-battery-value');
        const level = this._battery;
        const icon = iconForBattery(level);
        this._panelIcon.icon_name = icon;
        if (this._rowIcon)
            this._rowIcon.icon_name = icon;
        if (this._rowValue)
            this._rowValue.text = level != null ? `${level} %` : '—';
        if (this._config && this._config.show_percent) {
            this._panelLabel.text = level != null ? `${level}%` : '—';
            this._panelLabel.show();
        } else {
            this._panelLabel.hide();
        }
        this._updateTimeLabel();
    }

    _updateTimeLabel() {
        if (!this._rowTime)
            return;
        if (!this._lastUpdate) {
            this._rowTime.text = '';
            return;
        }
        const now = GLib.DateTime.new_now_local();
        const diff = Math.max(0, now.to_unix() - this._lastUpdate.to_unix());
        let text;
        if (diff < 60)
            text = 'ahora';
        else if (diff < 3600)
            text = `hace ${Math.floor(diff / 60)} min`;
        else if (diff < 86400)
            text = `hace ${Math.floor(diff / 3600)} h`;
        else
            text = `hace ${Math.floor(diff / 86400)} d`;
        this._rowTime.text = `· ${text}`;
    }

    _checkLowBattery() {
        const threshold = this._config ? this._config.low_battery_threshold : 0;
        const level = this._battery;
        if (!threshold || level == null)
            return;
        if (level <= threshold) {
            if (!this._lowNotified) {
                this._lowNotified = true;
                this._notify('Batería baja',
                    `Al ratón Razer le queda un ${level} %.`);
            }
        } else if (level > threshold + 5) {
            this._lowNotified = false;
        }
    }

    _notify(title, body) {
        try {
            const args = ['notify-send', '-a', 'Razer Battery', '-u', 'normal'];
            const icon = iconForBattery(this._battery);
            if (icon)
                args.push('-i', icon);
            args.push(title, body);
            const proc = Gio.Subprocess.new(args, Gio.SubprocessFlags.NONE);
            proc.wait_async(null, (p, res) => {
                try {
                    p.wait_finish(res);
                } catch (e) {
                    // ignore
                }
            });
        } catch (e) {
            console.warn(`razer-battery: could not send notification: ${e}`);
        }
    }

    _setupTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        const seconds = this._config ? this._config.refresh_seconds : 0;
        if (seconds > 0) {
            this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
                this._refresh();
                return GLib.SOURCE_CONTINUE;
            });
        }
    }
}
