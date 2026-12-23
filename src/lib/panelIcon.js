// Top bar button that toggles the terminal with the pointer, for people who
// do not want to reach for the keyboard. Secondary click opens a short menu
// instead: the terminal, the preferences and Ghostty's About dialog.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

export const PanelIcon = GObject.registerClass(
class PanelIconButton extends PanelMenu.Button {
    constructor({onToggle, onShow, onPreferences, onAbout, isVisible, hasWindow}) {
        super(0.5, 'Ghostty Quick Terminal');
        // GNOME 51 opens a panel menu from a click gesture, and a gesture
        // claims the press before the actor is told about it, which left the
        // primary click opening the menu instead of the terminal. The
        // gesture goes, and `vfunc_event` below decides per button. Older
        // shells have no such gesture, hence the guard.
        this._clickGesture?.set_enabled(false);
        this._onToggle = onToggle;
        this.add_child(new St.Icon({
            icon_name: 'utilities-terminal-symbolic',
            style_class: 'system-status-icon',
        }));

        const show = new PopupMenu.PopupSwitchMenuItem(_('Show'), false);
        show.connect('toggled', (_item, state) => {
            // Setting the switch when the menu opens says so here too, and
            // showing a terminal that is already there takes the focus.
            if (state === isVisible())
                return;
            // Closed first: showing the terminal from inside the click
            // leaves the menu open on top of it, holding the keyboard.
            this.menu.close();
            onShow(state);
        });
        this.menu.addMenuItem(show);

        const prefs = new PopupMenu.PopupMenuItem(_('Preferences'));
        prefs.connect('activate', () => onPreferences());
        this.menu.addMenuItem(prefs);

        const about = new PopupMenu.PopupMenuItem(_('About Ghostty'));
        about.connect('activate', () => onAbout());
        this.menu.addMenuItem(about);

        // Ghostty draws its About dialog inside its own window, so without
        // one the item says so instead of doing nothing.
        this.menu.connect('open-state-changed', (_menu, open) => {
            if (!open)
                return;
            show.setToggleState(isVisible());
            about.setSensitive(hasWindow());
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
