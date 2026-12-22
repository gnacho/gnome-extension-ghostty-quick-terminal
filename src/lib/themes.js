// Ghostty ships 819 themes, which is too many to type a name into and far
// too many to scroll. The preferences offer them as a searchable list
// instead, so a name that does not exist cannot be picked at all: Ghostty
// ignores an unknown theme without a word, and that silence was the whole
// problem with a text field.
//
// Pinning is deliberately thin. The ones Ghostty signs itself are pinned
// because that is a fact about the theme, not an opinion, and a short group
// of widely used ones is pinned because they are what people come looking
// for. Everything else stays alphabetical, in the order Ghostty lists it.

// Names verified against `ghostty +list-themes` rather than from memory,
// which matters more than it sounds: there is no plain `Solarized Dark` in
// the set, `Tokyo Night` is spelled `TokyoNight`, and the One Dark port is
// called `Atom One Dark`. A name that is not installed is dropped from the
// group rather than offered and ignored.
export const POPULAR = [
    'Catppuccin Mocha',
    'Catppuccin Latte',
    'Dracula',
    'Nord',
    'Gruvbox Dark',
    'Gruvbox Light',
    'TokyoNight',
    'Rose Pine',
    'Rose Pine Dawn',
    'Atom One Dark',
    'Everforest Dark Hard',
    'Monokai Pro',
];

// `ghostty +list-themes --plain` marks where each theme came from. The
// marker is only stripped at the end of the line, because a name can carry
// brackets of its own: `Black Metal (Bathory) (resources)` is one theme.
const SOURCE_MARKER = /\s+\((?:resources|user)\)$/;

export function parseThemes(stdout) {
    return String(stdout)
        .split('\n')
        .map(line => line.replace(SOURCE_MARKER, '').trim())
        .filter(line => line !== '');
}

// Groups the names for the picker. The empty string leads, which is the
// value meaning the Ghostty config decides, and a name saved for a theme
// that is no longer installed is kept at the end so opening the
// preferences does not quietly drop it.
export function themeSections(names, current = '') {
    const all = [];
    for (const name of parseThemes(Array.isArray(names) ? names.join('\n') : names)) {
        if (!all.includes(name))
            all.push(name);
    }
    const builtin = all.filter(name => name.startsWith('Builtin '));
    const popular = POPULAR.filter(name => all.includes(name));
    const pinned = new Set([...builtin, ...popular]);
    const rest = all.filter(name => !pinned.has(name));

    const sections = [{key: 'config', items: ['']}];
    if (builtin.length > 0)
        sections.push({key: 'builtin', items: builtin});
    if (popular.length > 0)
        sections.push({key: 'popular', items: popular});
    if (rest.length > 0)
        sections.push({key: 'all', items: rest});
    if (current !== '' && !all.includes(current))
        sections.push({key: 'missing', items: [current]});
    return sections;
}

// The flat value list behind the picker, in the order the sections are
// shown, which is what turns a selected row back into a setting.
export function themeValues(sections) {
    return sections.flatMap(section => section.items);
}
