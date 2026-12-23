// Hands the desktop's own keys to a window for as long as it needs them. No
// GNOME imports, unit tested.

// While a combination is being captured the compositor has to hand over the
// combinations it owns, or a shortcut the desktop already answers to can
// never be typed into the dialog: the shell acts on it and the key press
// never reaches the client. GNOME grants this to the focused window and
// takes it back when the window asks, which is what every shortcut editor on
// this desktop does, GNOME Settings included.
//
// `widget` is the widget doing the capture. Returns the call that gives the
// keys back, or null when there is nothing to inhibit, so the caller can
// always treat the result the same way. A window that is not on screen yet
// has no surface, and a backend that does not implement the protocol has no
// such call, and neither case is worth failing over: the capture still works
// for every combination the desktop leaves alone.
export function inhibitSystemShortcuts(widget) {
    const surface = widget?.get_root?.()?.get_surface?.();
    if (!surface || typeof surface.inhibit_system_shortcuts !== 'function')
        return null;
    surface.inhibit_system_shortcuts(null);
    return () => surface.restore_system_shortcuts();
}
