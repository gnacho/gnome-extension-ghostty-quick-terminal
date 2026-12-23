# Changelog

## [0.2.5](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/compare/v0.2.1...v0.2.5) (2026-12-23)


### Features

* **settings:** open at 80 percent, tabs at the bottom, panel icon on ([f93ddd7](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/f93ddd71fff7ea05d4ed48dd1909613fc3bda25c))
* **prefs:** split the preferences into pages and keep them above the terminal ([21c851a](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/21c851a6cc37a532cdd3ba59c33a3f5a1e694b8f))
* **tabs:** trade the splits and the Ghostty config for preferences ([053f971](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/053f971e065e60b9266ea8c8c5dc075930abec8e))
* **menu:** close a tab and rename one from the panel menu ([12b03b8](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/12b03b8f025cf3a7cd373ead128e3ac93e7656ad))
* **tabs:** put the window actions on the menu a tab opens ([ae7bd7d](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/ae7bd7d2872d5bc2c5bc3080c4a49153a69e69a5))
* drop what the tab bar brings along and nobody asked for ([cf248e4](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/cf248e43fb60bfc4aeb84a7299ed3a4bdff1ee68))
* put the buttons where the tab bar can hold them ([428b271](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/428b27175fb14c6bcea9ebffcd01229e50092e8b))
* give the tab overview a key to open it with ([9d41d93](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/9d41d93f02337cd3857051977cd9a76cc750ae72))
* translate the interface, starting with Spanish ([c3511f8](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/c3511f8507d3790c13450124fb0206f5ed967a53))
* mirror the Ghostty settings a drop-down needs ([23a957c](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/23a957c325774c8286f9fc317c4d1f31852c3b05))
* pick a theme from a list instead of typing one ([0d33a81](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/0d33a81f21e0c5c89c90809120ae5f221cfebb45))
* bind the resize shortcuts to Ctrl and the arrows ([ac0b901](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/ac0b901e37b782a0edda8e429aad8b26e5229661))
* carry Ghostty's menu on the panel icon ([bb7047a](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/bb7047aab1eab866b0962a45567bcf43e634b479))
* name the monitors as the desktop names them ([d6b73c3](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/d6b73c377d50d17c71f503be2f33e99f370a87ae))
* reach maximize from the preferences ([b3f6bb1](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/b3f6bb1df8d49aeb8cd48773bf9663a0edeb5f98))
* fill the screen and go back ([699fb10](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/699fb10e56edb310e93a2d714b6c3c604e8359bf))
* apply appearance to the terminal already open ([51f839f](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/51f839f2c1d08d0b96648b7aff7b6b1679dda951))
* cover part of the drop edge instead of all of it ([8e2b832](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/8e2b832319f8eac6fab9d595acebe96aa4e6d659))
* say when a shortcut is already taken ([5c3843b](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/5c3843b904ec5299ec5378a024ee2069676fa3f1))
* set the tab bar, opacity and theme per terminal ([e8999cf](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/e8999cf0c186888c794c957db67ad02904dc4765))
* toggle the terminal from a panel icon ([724c0e6](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/724c0e61b5b362909c313a8196c22f04b71d89c6))
* resize the terminal with the keyboard ([8ad4265](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/8ad42654db2b9ae02bb5a201ebe1704b9fe37a1f))
* choose the monitor the terminal drops on ([7543966](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/75439661ee4257c7906f0a973c70f7b465830da8))


### Bug Fixes

* **overview:** move the tab overview off a combination GTK claims ([d51cf28](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/d51cf28e4139f39d05daef312e6d0d5c3551c3a0))
* **shortcuts:** let Ctrl+Escape be set, and make it the default ([3485f2a](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/3485f2af83acc19ed797f940b0d7590e3c234229))
* **prefs:** take the desktop keys while a shortcut is captured ([#7](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/issues/7)) ([77a2784](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/77a2784331c450cd46bd694aec30315b223323c8))
* **headless:** let the pinned config check count none without dying ([c2ff100](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/c2ff100ef7bb9a91b483c69ef6ecf59244e56be9))
* **i18n:** stop the template generator dropping non-ASCII characters ([69f8a43](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/69f8a43347b1b3367e10b105510ecf8aa2615c50))
* drop a theme name that is more than one line ([eab9c09](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/eab9c099d259b1bc560a4a263dc2090361db9f2b))
* stop GTK asserting on an icon of no size ([f183948](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/f1839484a980840b004a8087564182a06681a5f3))
* hand back the keys the drop-down cannot honour ([fda8e1a](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/fda8e1ad9c9f3986f2c79b7c9245e777ea26fd80))
* the resize arrows pointed the wrong way ([51530d8](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/51530d80dbbe7b798335157ecfce31d42ec87dc0))
* the hidden tab bar was hiding nothing ([9522b4b](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/9522b4ba49487b4b2192fe2ea664c9720ad22b39))
* stop a maximized window eating the placement ([79cffe4](https://github.com/gnacho/gnome-extension-ghostty-quick-terminal/commit/79cffe4fa5123c6271e34aebfe624a5a88badad7))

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
