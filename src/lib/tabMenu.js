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
// Close Tab is left out on purpose. Ghostty's own item for the clicked tab is
// `prompt-context-tab-title`, a context action distinct from the one for the
// selected tab, and it publishes no such thing for closing: `close-tab` acts
// on the tab that is selected, which in a menu opened from another tab would
// close the wrong one.
//
// Moving a tab is left out for the plainer reason that there is no action at
// all, only the `ctrl+shift+page_up` and `page_down` keybinds.
export const TAB_MENU_SECTIONS = [
    [
        {action: 'win.new-tab', label: N_('New Tab')},
    ],
    [
        {action: 'win.split-right', label: N_('Split Right')},
        {action: 'win.split-left', label: N_('Split Left')},
        {action: 'win.split-down', label: N_('Split Down')},
        {action: 'win.split-up', label: N_('Split Up')},
    ],
    [
        {action: 'win.toggle-command-palette', label: N_('Command Palette')},
        {action: 'app.open-config', target: 'os-open', label: N_('Open Configuration')},
        {action: 'app.reload-config', label: N_('Reload Configuration')},
    ],
];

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

function itemXml({action, label, target}, translate) {
    const attributes = [
        `<attribute name="label">${escapeXml(translate(label))}</attribute>`,
        `<attribute name="action">${escapeXml(action)}</attribute>`,
    ];
    // Already translated by the time it is written, so the file says nothing
    // about translation: GTK would look the label up in Ghostty's own
    // catalogue, which does not have the extension's strings.
    if (target !== undefined)
        attributes.push(`<attribute name="target">${escapeXml(target)}</attribute>`);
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
export function extendTabMenu(uiText, translate = text => text) {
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
    const sections = TAB_MENU_SECTIONS
        .map(items => `<section>${items.map(item => itemXml(item, translate)).join('')}</section>`)
        .join('');
    // At the end of the menu rather than the start, so Ghostty's own Change
    // Tab Title stays where its users already reach for it: at the top.
    return `${uiText.slice(0, end)}${MARK}${sections}${uiText.slice(end)}`;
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
