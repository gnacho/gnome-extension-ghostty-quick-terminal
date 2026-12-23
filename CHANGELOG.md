# Changelog

## [0.2.1](https://github.com/abn/gnome-extension-ghostty-quick-terminal/compare/v0.2.0...v0.2.1) (2026-12-22)


### Bug Fixes

* hide the terminal by inhibiting its mapped state ([a03ff7a](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/a03ff7ad5a7150d6f8c031f3d01522ad6485407b))
* pin C.UTF-8 locale in headless test harness ([c38423f](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/c38423fa1eedaa965ef9093d0a3b02a0bb105659))
* preserve parked window identity across locks ([6c0d2ef](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/6c0d2ef6eeb6c2a6bdaf2a975717de32cf6580ac))

## [0.2.0](https://github.com/abn/gnome-extension-ghostty-quick-terminal/compare/v0.1.0...v0.2.0) (2026-11-24)


### Features

* resize quick terminal by dragging its edge ([fba47e5](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/fba47e556f6b765a8a3d0f040e5c41be95de7035))


### Bug Fixes

* keep focus restore on the active workspace ([569eb52](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/569eb520ae1c507027137cf335c16bf851767e76))
* keep hidden terminal hidden across locks ([fa98820](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/fa98820bc9b007d610b762afd916afd4b4db45c5))
* support GNOME Shell 51 ([7b021c2](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/7b021c2ef13c4be6c8cb6fb7aebda8fbd1f872b4))

## 0.1.0 (2026-10-31)


### Features

* default the shortcut to Control and grave ([767f97c](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/767f97cdb58e2f2239ab29b4cd85e6c09fa0dfc0))
* keep the terminal up while wl-copy borrows focus ([ef77724](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/ef77724e962cfddbf8a70739c47cab8c68d08939))
* shell-owned Ghostty drop-down terminal ([090f7a9](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/090f7a9ed82a600d33c7ffbbb9b3abfb154becca))


### Bug Fixes

* adopt the next owned window when one closes ([6e5fe68](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/6e5fe68f12d5f855819158cbd07a4c5852c281c3))
* filter hidden terminal from workspace animation ([a586f16](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/a586f169fce97a95cede14ebb64ef8706508297e))
* hide the quick terminal without minimising ([3b07923](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/3b07923e06232d091f197503bb0abf5852edfe72))
* keep the hidden terminal out of the workspace switch ([d872cd7](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/d872cd72130e205837fff8fc98fc4e7bedc90465))
* launch Ghostty without Meta.WaylandClient ([514cf3d](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/514cf3d84be9a1b4509fe0e7a6768b170bf54d6c))
* **prefs:** link to the Ghostty config reference ([938e0b3](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/938e0b39a0d76d11e2af0e4072217351b6e0f2e6))
* survive a process that outlives its window ([de92f7f](https://github.com/abn/gnome-extension-ghostty-quick-terminal/commit/de92f7facd1de1e2d688549836c509e4a64a2965))
