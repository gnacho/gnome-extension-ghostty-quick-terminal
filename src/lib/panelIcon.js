// Top bar button that toggles the terminal with the pointer, for people who
// do not want to reach for the keyboard. Secondary click opens Ghostty's own
// menu instead, which the drop-down has no title bar to carry.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {WINDOW_ACTIONS} from './windowActions.js';

export const PanelIcon = GObject.registerClass(
class PanelIconButton extends PanelMenu.Button {
    constructor({onToggle, onAction, onPreferences, hasWindow}) {
        super(0.5, 'Ghostty Quick Terminal');
        // GNOME 51 opens a panel menu from a click gesture, and a gesture
        // claims the press before the actor is told about it, which left the
        // primary click opening the menu instead of the terminal. The
        // gesture goes, and `vfunc_event` below decides per button. Older
        // shells have no such gesture, hence the guard.
        this._clickGesture?.set_enabled(false);
        this._onToggle = onToggle;
        this._hasWindow = hasWindow;
        this.add_child(new St.Icon({
            icon_name: 'utilities-terminal-symbolic',
            style_class: 'system-status-icon',
        }));

        this._actionItems = WINDOW_ACTIONS.map(({action, label, target}) => {
            const item = new PopupMenu.PopupMenuItem(_(label));
            item.connect('activate', () => onAction(action, target));
            this.menu.addMenuItem(item);
            return item;
        });

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const prefs = new PopupMenu.PopupMenuItem(_('Preferences'));
        prefs.connect('activate', () => onPreferences());
        this.menu.addMenuItem(prefs);

        // Without a terminal there is nothing to open a tab in, and an item
        // that does nothing is worse than one that says so.
        this.menu.connect('open-state-changed', (_menu, open) => {
            if (!open)
                return;
            const live = this._hasWindow();
            for (const item of this._actionItems)
                item.setSensitive(live);
        });
    }

    // The button is the whole interaction on the primary button, so the
    // default handler, which would open the menu, is not wanted.
    vfunc_event(event) {
        const type = event.type();
        if (type !== Clutter.EventType.BUTTON_PRESS && type !== Clutter.EventType.TOUCH_BEGIN)
            return Clutter.EVENT_PROPAGATE;
        if (type === Clutter.EventType.BUTTON_PRESS &&
            event.get_button() === Clutter.BUTTON_SECONDARY) {
            this.menu.toggle();
            return Clutter.EVENT_STOP;
        }
        this.menu.close();
        this._onToggle();
        return Clutter.EVENT_PROPAGATE;
    }
});
