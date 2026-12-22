// Top bar button that toggles the terminal with the pointer, for people who
// do not want to reach for the keyboard.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

export const PanelIcon = GObject.registerClass(
class PanelIconButton extends PanelMenu.Button {
    constructor(onToggle) {
        // No menu: the button is the whole interaction.
        super(0.5, 'Ghostty Quick Terminal', true);
        this._onToggle = onToggle;
        this.add_child(new St.Icon({
            icon_name: 'utilities-terminal-symbolic',
            style_class: 'system-status-icon',
        }));
    }

    vfunc_event(event) {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN)
            this._onToggle();
        return Clutter.EVENT_PROPAGATE;
    }
});
