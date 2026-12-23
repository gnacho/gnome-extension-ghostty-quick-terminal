.DEFAULT_GOAL := help

UUID   := ghostty-quick-terminal@abn.is
SCHEMA := src/schemas/org.gnome.shell.extensions.ghostty-quick-terminal.gschema.xml
ZIP    := dist/$(UUID).shell-extension.zip
JS     := $(shell find src tests -name '*.js')
PO     := $(wildcard po/*.po)
POT    := po/ghostty-quick-terminal.pot

ESLINT := node_modules/.bin/eslint

.PHONY: setup build install uninstall check fmt lint test clean docs/check js/check schema/check metadata/check po po/check release/check test/headless help

##@ Bootstrap

setup: ## Install git hooks and generate tool shims
	@./.agents/bootstrap.sh

##@ Build & Quality

build: $(ZIP) ## Pack the extension into dist/

$(ZIP): $(JS) src/metadata.json src/quick-terminal.conf $(SCHEMA) $(PO)
	@mkdir -p dist
	gnome-extensions pack --force --out-dir=dist --extra-source=lib --extra-source=quick-terminal.conf --schema=schemas/$(notdir $(SCHEMA)) --podir=../po src

install: build ## Install the packed extension for the current user
	gnome-extensions install --force $(ZIP)
	@printf 'Log out and back in, then: gnome-extensions enable $(UUID)\n'

uninstall: ## Remove the extension for the current user
	gnome-extensions uninstall $(UUID)

check: lint test ## Run every quality gate (used by hooks and CI)

fmt: $(ESLINT) ## Fix what ESLint can fix
	$(ESLINT) . --fix

# pre-commit owns file hygiene, shellcheck and the editorial invariants, and
# calls the project gates below. Same set the installed git hooks run.
lint: ## Run every pre-commit hook across the tree
	pre-commit run --all-files --show-diff-on-failure

test: ## Run unit tests for the pure modules
	gjs -m tests/run.js

test/headless: build ## Drive the built extension in an isolated headless shell
	@./test/headless/run.sh $(ZIP) $(UUID)

clean: ## Remove build artifacts
	rm -rf build dist

##@ Utilities

docs/check: ## Validate the docs wiki as an OKF v0.2 bundle
	@./.agents/scripts/docs-check.sh docs

# GNOME Shell's own ESLint rules, as the review guidelines recommend.
js/check: $(ESLINT) ## Lint JS with GNOME Shell's ESLint rules
	@$(ESLINT) . && printf 'js/check: ok\n'

$(ESLINT): package.json package-lock.json
	npm ci --no-audit --no-fund --loglevel=error
	@touch $(ESLINT)

# extensions.gnome.org owns the version field; shipping one breaks updates.
metadata/check: ## Validate metadata.json for extensions.gnome.org
	@python3 -c 'import json,sys; m=json.load(open("src/metadata.json")); \
	  sys.exit("metadata/check: drop the version field" if "version" in m else 0); ' \
	  && printf 'metadata/check: ok\n'

release/check: ## Check that TAG matches version-name in metadata.json
	@test -n "$(TAG)" || { printf 'release/check: pass TAG=vX.Y.Z\n'; exit 1; }
	@python3 -c 'import json,sys; m=json.load(open("src/metadata.json")); \
	  sys.exit(0 if "v"+m["version-name"]=="$(TAG)" else "release/check: tag $(TAG) does not match version-name "+m["version-name"])' \
	  && printf 'release/check: ok\n'

# Regenerates the template from the sources and merges it into every
# catalogue, leaving new strings untranslated rather than guessed.
#
# The header xgettext writes is thrown away for the one the template already
# carries, but it is asked for rather than omitted: told to omit it, xgettext
# has no charset to write in and falls back to ASCII, which silently drops
# every non-ASCII character out of the strings themselves. A msgid that lost
# its apostrophe stops matching the source, and gettext then finds nothing to
# translate and quietly answers in English.
po: ## Update the translation template and catalogues from the sources
	@xgettext --from-code=UTF-8 --language=JavaScript --keyword=_ --keyword=N_ --keyword=translate \
	  --package-name='Ghostty Quick Terminal' --copyright-holder='' \
	  --msgid-bugs-address='https://github.com/abn/gnome-extension-ghostty-quick-terminal/issues' \
	  --add-comments=Translators --sort-by-file -o po/.full.pot \
	  $(shell find src -name '*.js' | sort)
	@sed '1,/^$$/d' po/.full.pot > po/.body.pot && rm -f po/.full.pot
	@head -11 $(POT) > po/.head.pot
	@cat po/.head.pot po/.body.pot > $(POT) && rm -f po/.head.pot po/.body.pot
	@for po in $(PO); do msgmerge --quiet --update --backup=none $$po $(POT); done
	@printf 'po: updated\n'

po/check: ## Check the catalogues compile and cover the template
	@for po in $(PO); do msgfmt --check -o /dev/null $$po || exit 1; done
	@for po in $(PO); do msgcmp $$po $(POT) || exit 1; done
	@printf 'po/check: ok\n'

schema/check: ## Validate the GSettings schema
	@glib-compile-schemas --strict --dry-run src/schemas && printf 'schema/check: ok\n'

help: ## Show this help
	@awk 'BEGIN {FS = ":.*##"; printf "\nUsage:\n  make \033[36m<target>\033[0m\n"} \
	  /^[a-zA-Z0-9_/-]+:.*?##/ { printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2 } \
	  /^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) }' $(MAKEFILE_LIST)
