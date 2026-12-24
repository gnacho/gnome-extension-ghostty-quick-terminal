// The menu a tab opens on a secondary click. Ghostty puts one item in it,
// Change Tab Title, and draws it in its own process, so there is no bus call
// that adds to it. What there is, is the file it is built from: GIO takes
// `G_RESOURCE_OVERLAYS`, which swaps a resource inside a binary for a file on
// disk, and the extension is what launches Ghostty.
//
// This module is the pure half: it takes the interface file as Ghostty ships
// it and returns the same file with the items added. No GNOME imports, unit
// tested.

// The labels go through gettext where the menu is written, which cannot see
// them from here, so they are marked for extraction instead.
const N_ = text => text;

// Ghostty's own action names, so the two agree, and only actions its window
// really publishes: an item pointing at an action that is not there sits in
// the menu greyed out, which is worse than not being in the menu.
//
// Close Tab, Copy and Paste act on the tab that is selected, which in a menu
// opened from another tab would be the wrong one. `SELECT_CLICKED` below makes
// the clicked tab the selected one first, and without it they are left out.
//
// Moving a tab is left out because there is no action for it at all: Ghostty
// 1.4.0 and its main branch both carry `move_tab` as a keybind and nothing
// else, and no action runs a keybind. Dragging a tab along the bar reorders
// it, and the palette below lists Move Tab Left and Move Tab Right, so a
// pointer is not shut out of it.
//
// Short on purpose otherwise. The splits are one click away in the dropdown
// beside the new tab button, which sits in this same bar, and the Ghostty
// configuration belongs to Ghostty rather than to a menu about one tab.
//
// The last item is the odd one: it is not a Ghostty action at all, because
// there is none that reaches the shell. `app.new-window-command` runs a
// command, and the command asks the shell to open the extension's
// preferences, so a window does flash while it runs. The parameter is
// Ghostty's own CLI, parsed by `Overrides.parse`: everything after `-e` is
// the command, taken as it is with no shell in between.
//
// What keeps that window from outliving the command is `wait-after-command`,
// pinned off in `quick-terminal.conf`, which says why: with it on, measured,
// the window stays, and a second window of this process has no decoration
// and nothing that closes it.
export function tabMenuSections(uuid, selectsClicked = true) {
    const sections = [
        [
            {action: 'win.new-tab', label: N_('New Tab')},
            // Without a mode Ghostty logs a complaint and closes nothing.
            ...selectsClicked
                ? [{action: 'win.close-tab', target: 'this', label: N_('Close Tab')}] : [],
        ],
        ...selectsClicked ? [[
            {action: 'win.copy', label: N_('Copy')},
            {action: 'win.paste', label: N_('Paste')},
        ]] : [],
        [
            {action: 'win.toggle-command-palette', label: N_('Command Palette')},
        ],
    ];
    // A name the extension system allows, and nothing else, since it is
    // written into a command line. An extension with a stranger name than
    // that loses the item rather than taking the rest of the menu down.
    if (uuid && /^[\w.@-]+$/.test(uuid))
        sections.push([settingsItem(uuid)]);
    return sections;
}

export function settingsItem(uuid) {
    return {
        action: 'app.new-window-command',
        // The same word the panel menu uses, so the two ways to the same
        // dialog are not two different names for it.
        label: N_('Preferences'),
        argv: ['-e', 'gnome-extensions', 'prefs', uuid],
    };
}

// The tab view announces the clicked tab with `setup-menu` just before the menu
// opens, handing over the view and the page. Those are the arguments of
// libadwaita's own function for selecting a tab, and GtkBuilder looks up a
// handler it was not given among the loaded libraries, so naming the function
// is enough. The signal comes again with no page when the menu closes, which
// libadwaita turns down with a line in the log and nothing else.
const SETUP_MENU = '<signal name="setup-menu" handler="setup_tab_menu"/>';
const SELECT_CLICKED =
    '<signal name="setup-menu" handler="adw_tab_view_set_selected_page"/>';

const ANCHOR = '<menu id="tab_context_menu">';

// Marks the file as ours, so a second pass over a file that already carries
// the items leaves it alone rather than writing them twice.
const MARK = '<!-- tab menu extended by the Ghostty quick terminal extension -->';

function escapeXml(text) {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}

// An array of strings as GVariant text, the form GtkBuilder parses when an
// attribute says what type it is. Single quotes and backslashes are what the
// format itself is made of, so they are escaped rather than trusted.
function variantText(argv) {
    const quoted = argv
        .map(word => word.replaceAll('\\', '\\\\').replaceAll("'", "\\'"))
        .map(word => `'${word}'`);
    return `[${quoted.join(',')}]`;
}

// Already translated by the time it is written, so the file says nothing
// about translation: GTK would look the label up in Ghostty's own catalogue,
// which does not have the extension's strings.
//
// `type` on the parameter is what lets a menu carry more than a plain string,
// and the one item with a command needs an array of them.
function itemXml({action, label, target, argv}, translate) {
    const attributes = [
        `<attribute name="label">${escapeXml(translate(label))}</attribute>`,
        `<attribute name="action">${escapeXml(action)}</attribute>`,
    ];
    if (target)
        attributes.push(`<attribute name="target">${escapeXml(target)}</attribute>`);
    if (argv)
        attributes.push(`<attribute name="target" type="as">${escapeXml(variantText(argv))}</attribute>`);
    return `<item>${attributes.join('')}</item>`;
}

// Where the menu the anchor opens is closed, counting the menus that open
// inside it so a nested one does not pass for the end. Returns -1 when the
// element is never closed, which is a file to leave alone rather than cut in
// half.
function menuEnd(uiText, start) {
    const tag = /<(\/?)menu[\s>]/g;
    tag.lastIndex = start;
    let depth = 0;
    let match;
    while ((match = tag.exec(uiText)) !== null) {
        depth += match[1] === '/' ? -1 : 1;
        if (depth === 0)
            return match.index;
    }
    return -1;
}

// Returns the interface file with the items added to the tab menu, or null
// when it cannot be done, which is the signal to launch Ghostty untouched.
// A file without the menu is a Ghostty that has moved on, and guessing where
// the items go in a file we no longer recognise is how a window ends up
// failing to build at all.
export function extendTabMenu(uiText, translate = text => text, uuid = null) {
    if (typeof uiText !== 'string')
        return null;
    const start = uiText.indexOf(ANCHOR);
    if (start === -1)
        return null;
    if (uiText.includes(MARK))
        return uiText;
    const end = menuEnd(uiText, start);
    if (end === -1)
        return null;
    const selectsClicked = uiText.includes(SETUP_MENU);
    const sections = tabMenuSections(uuid, selectsClicked)
        .map(items => `<section>${items.map(item => itemXml(item, translate)).join('')}</section>`)
        .join('');
    // At the end of the menu rather than the start, so Ghostty's own Change
    // Tab Title stays where its users already reach for it: at the top.
    return `${uiText.slice(0, end)}${MARK}${sections}${uiText.slice(end)}`
        .replace(SETUP_MENU, `${SETUP_MENU}${SELECT_CLICKED}`);
}

// The value `G_RESOURCE_OVERLAYS` takes: the resource to replace, then the
// file to replace it with. GIO reads several of them separated by colons, so
// a path with a colon in it cannot be expressed and is refused rather than
// written as something GIO would read as two halves.
export function resourceOverlay(resource, path) {
    if (!resource || !path || path.includes(':') || resource.includes(':'))
        return null;
    return `${resource}=${path}`;
}
