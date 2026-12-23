// Keeps the preferences in front of the terminal they change. The terminal
// sits above other windows, so a tall one covers them. A transient would
// settle it, but the preferences are opened by GNOME in a process that knows
// nothing about Ghostty's window, so it is done with the stacking instead.

// Every extension's preferences come from this one application, so the title,
// which is the extension name, tells them apart.
const PREFS_WM_CLASS = 'org.gnome.Shell.Extensions';

export class PrefsWindow {
    constructor({title, terminal}) {
        this._title = title;
        this._terminal = terminal;
        this._window = null;
        this._unmanagedId = 0;
        this._raisedOver = null;
        this._raisedId = 0;
        this._mapId = global.window_manager.connect('map',
            (_wm, actor) => {
                // Opened from the terminal's own menu, the dialog comes
                // without the token that would let it take the keyboard.
                if (this._adopt(actor.meta_window) && this._terminal.visible)
                    this._window.activate(global.get_current_time());
            });
        for (const actor of global.get_window_actors())
            this._adopt(actor.meta_window);
    }

    matches(window) {
        return window?.get_wm_class() === PREFS_WM_CLASS && window.get_title() === this._title;
    }

    _adopt(window) {
        if (this._window || !this.matches(window))
            return false;
        this._window = window;
        this._unmanagedId = window.connect('unmanaged', () => this._release());
        this.sync();
        return true;
    }

    _release() {
        this._unwatchTerminal();
        this._window?.disconnect(this._unmanagedId);
        this._unmanagedId = 0;
        this._window = null;
    }

    _unwatchTerminal() {
        this._raisedOver?.disconnect(this._raisedId);
        this._raisedOver = null;
        this._raisedId = 0;
    }

    // Above only while there is a terminal to be above of. The rest of the
    // time this is a window like any other.
    sync() {
        this._unwatchTerminal();
        if (!this._window)
            return;
        const terminal = this._terminal.visible ? this._terminal.window : null;
        if (!terminal) {
            if (this._window.above)
                this._window.unmake_above();
            return;
        }
        // Both share a layer from here on, and a click on the terminal
        // raises it within that layer.
        this._raisedOver = terminal;
        this._raisedId = terminal.connect('raised', () => this._window?.raise());
        if (!this._window.above)
            this._window.make_above();
        this._window.raise();
    }

    destroy() {
        global.window_manager.disconnect(this._mapId);
        const window = this._window;
        this._release();
        if (window?.above)
            window.unmake_above();
    }
}
