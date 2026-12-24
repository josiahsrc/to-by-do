#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
box=$(mktemp -d)
trap 'rm -rf "$box"' EXIT
export GH_STATE=$box/gh PATH=$box/bin:$PATH
export GIT_CONFIG_GLOBAL=$box/gitconfig
git config --global user.name Test
git config --global user.email test@example.com
git config --global init.defaultBranch main
git config --global advice.detachedHead false
mkdir -p "$box/bin" "$GH_STATE" "$box/files"

cat >"$box/bin/gh" <<'END'
#!/usr/bin/env bash
state=$GH_STATE/$3
[ "${GH_FAILS:-}" != "$2" ] || exit 1
case $2 in
  view) [ -f "$state" ] && cat "$state" ;;
  create) echo true >"$state" ;;
  edit) git ls-remote --exit-code origin "refs/tags/$3" >/dev/null && echo false >"$state" ;;
  delete) rm "$state" ;;
esac
END
chmod +x "$box/bin/gh"
export GITHUB_REPOSITORY=someone/to-by-do
for name in mac.dmg mac.app.tar.gz windows.exe linux.AppImage linux.deb; do
  echo x >"$box/files/To-by-do-$name"
  [ $name = mac.dmg ] || printf 'signed %s' "$name" >"$box/files/To-by-do-$name.sig"
done

git init -q --bare "$box/remote"
git clone -q "$box/remote" "$box/josiah" 2>/dev/null
cd "$box/josiah"
mkdir -p src-tauri ui wireframe .github
printf '[package]\nname = "to-by-do"\nversion = "0.1.0"\n\n[dependencies]\nserde = { version = "1" }\n' >src-tauri/Cargo.toml
printf '[[package]]\nname = "tiny"\nversion = "0.1.0"\n\n[[package]]\nname = "to-by-do"\nversion = "0.1.0"\n' >src-tauri/Cargo.lock
git add . && git commit -q -m 'Start' && git push -q origin main

push() {
  git pull -q --rebase origin main
  mkdir -p "$(dirname "$2")"
  echo "$RANDOM$RANDOM" >>"$2"
  git add . && git commit -q -m "$1" && git push -q origin main
}
start_run() {
  rm -rf "$box/ci"
  git clone -q "$box/remote" "$box/ci"
  commit=$(git -C "$box/ci" rev-parse HEAD)
  version=$(cd "$box/ci" && "$here/release.sh" next_version "$commit")
}
finish_run() { (cd "$box/ci" && "$here/release.sh" publish "$version" "$commit" "$box/files") >"$box/log" 2>&1; }
remote() { git -C "$box/remote" "$@"; }
is() {
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "WRONG $1: expected '$3', got '$2'"; exit 1; fi
}
released() {
  is "$1 is public" "$(cat "$GH_STATE/v$1")" false
  is "$1 is in the tagged code" "$(remote show "v$1:src-tauri/Cargo.toml" | grep -c "^version = \"$1\"")" 1
  is "$1 is in the tagged lock file" "$(remote show "v$1:src-tauri/Cargo.lock" | tail -n 1)" "version = \"$1\""
  is "$1 is offered to every system" "$(jq -r '[.version, (.platforms | length)] | join(" ")' "$box/files/latest.json")" "$1 5"
  is "$1 has the right Windows update" "$(jq -r '.platforms["windows-x86_64"] | .url + " " + .signature' "$box/files/latest.json")" \
    "https://github.com/someone/to-by-do/releases/download/v$1/To-by-do-windows.exe signed windows.exe"
  is "$1 is on main" "$(remote show main:src-tauri/Cargo.toml | grep '^version')" "version = \"$1\""
}

start_run
is 'first release uses the version in the code' "$version" 0.1.0
finish_run
released 0.1.0
is 'first release adds no commit' "$(remote rev-parse main)" "$(remote rev-parse v0.1.0)"

for path in README.md media/a.gif wireframe/index.html LICENSE .gitignore .github/workflows/build.yml; do push "Change $path" "$path"; done
start_run
is 'changes outside the app release nothing' "$version" ''

push 'Fix a cursor' ui/app.js
start_run
is 'an app change is a patch' "$version" 0.1.1
is 'the notes list only app changes' "$(cd "$box/ci" && "$here/release.sh" notes "$commit" | sed -n '/What changed/,$p' | sed -n '3,$p')" '- Fix a cursor'
finish_run
released 0.1.1
is 'other versions in the lock file are left alone' "$(remote show main:src-tauri/Cargo.lock | sed -n 3p)" 'version = "0.1.0"'
start_run
is 'the version commit releases nothing' "$version" ''

push 'Add a colour [Minor]' ui/style.css
push 'Tidy up' ui/app.js
start_run
is 'minor is found in an older commit' "$version" 0.2.0
is 'the marker is left out of the notes' "$(cd "$box/ci" && "$here/release.sh" notes "$commit" | tail -n 1)" '- Add a colour'
finish_run
released 0.2.0

push 'New look [major]' src-tauri/icons/icon.png
push 'Small thing [minor]' ui/app.js
start_run
is 'major wins over minor' "$version" 1.0.0
before=$(remote rev-parse main)
if GH_FAILS=create finish_run; then exit 1; fi
is 'a failed run leaves main alone' "$(remote rev-parse main)" "$before"
is 'a failed run leaves no tag' "$(remote tag --list v1.0.0)" ''
push 'Fix a typo' README.md
start_run
is 'a later README push still releases the app change' "$version" 1.0.0
if GH_FAILS=edit finish_run; then exit 1; fi
is 'a release that cannot be published leaves no tag' "$(remote tag --list v1.0.0)" ''
is 'a release that cannot be published leaves no draft' "$([ -f "$GH_STATE/v1.0.0" ] || echo gone)" gone
finish_run
released 1.0.0

push 'First of two' ui/app.js
start_run
push 'Second of two' ui/app.js
late=$(remote rev-parse main)
is 'two quick pushes: the first' "$version" 1.0.1
finish_run
released 1.0.1
is 'the tag holds the code that was built' "$(remote rev-parse 'v1.0.1^')" "$commit"
is 'the later push is kept' "$(remote rev-parse 'main^')" "$late"
if finish_run; then exit 1; fi
is 'publishing twice is refused' "$(grep -c 'already been released' "$box/log")" 1
is 'and the release stays public' "$(cat "$GH_STATE/v1.0.1")" false
start_run
is 'two quick pushes: the second' "$version" 1.0.2
is 'the notes list only the second' "$(cd "$box/ci" && "$here/release.sh" notes "$commit" | tail -n 1)" '- Second of two'
printf '#!/bin/sh\n[ -f refused ] || { touch refused; exit 1; }\n' >"$box/remote/hooks/pre-receive"
chmod +x "$box/remote/hooks/pre-receive"
finish_run
is 'a refused push is tried again' "$([ -f "$box/remote/refused" ] && echo yes)" yes
released 1.0.2

git pull -q --rebase origin main
"$here/release.sh" set_version 3.0.0
git commit -q -am 'Pick a version by hand' && git push -q origin main
start_run
is 'a version set by hand is used' "$version" 3.0.0
echo 'All release cases pass'
