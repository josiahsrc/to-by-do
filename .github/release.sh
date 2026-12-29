#!/usr/bin/env bash
set -euo pipefail

SHIPPED=(ui src-tauri)
ASSETS=(To-by-do-mac.dmg To-by-do-mac.app.tar.gz To-by-do-windows.exe To-by-do-linux.AppImage To-by-do-linux.deb)
UPDATES=(
  darwin-aarch64=To-by-do-mac.app.tar.gz
  darwin-x86_64=To-by-do-mac.app.tar.gz
  windows-x86_64=To-by-do-windows.exe
  linux-x86_64=To-by-do-linux.AppImage
  linux-x86_64-deb=To-by-do-linux.deb
)

last_version() {
  git tag --list 'v*' --sort=-version:refname | sed -n '/^v[0-9]*\.[0-9]*\.[0-9]*$/{s/v//p;q;}'
}

code_version() {
  git show "$1:src-tauri/Cargo.toml" | sed -n '/^version = /{s/.*"\(.*\)"/\1/p;q;}'
}

newest() {
  printf '%s\n' "$@" | sort -V | tail -n 1
}

next_version() {
  local commit=$1 last code major minor patch
  last=$(last_version)
  code=$(code_version "$commit")
  if [ -z "$last" ]; then
    echo "$code"
    return
  fi
  if git diff --quiet "v$last" "$commit" -- "${SHIPPED[@]}"; then
    return
  fi
  IFS=. read -r major minor patch <<<"$last"
  case "$(git log --format=%B "v$last..$commit" | tr '[:upper:]' '[:lower:]')" in
    *'[major]'*) newest "$((major + 1)).0.0" "$code" ;;
    *'[minor]'*) newest "$major.$((minor + 1)).0" "$code" ;;
    *) newest "$major.$minor.$((patch + 1))" "$code" ;;
  esac
}

set_version() {
  VERSION=$1 perl -0pi -e 's/(name = "to-by-do"\r?\nversion = ")[^"]+/$1$ENV{VERSION}/' \
    src-tauri/Cargo.toml src-tauri/Cargo.lock
}

commit_with_version() {
  git checkout -q --detach "$1"
  if [ "$(newest "$2" "$(code_version HEAD)")" != "$(code_version HEAD)" ]; then
    set_version "$2"
    git commit -q -m "Version $2" src-tauri/Cargo.toml src-tauri/Cargo.lock
  fi
  git rev-parse HEAD
}

notes() {
  local last
  last=$(last_version)
  cat <<'END'
**Which file do I need?**

- **Mac:** `To-by-do-mac.dmg`, for Apple silicon and Intel, macOS 15 or later
- **Windows:** `To-by-do-windows.exe`, for Windows 10 or later
- **Linux:** `To-by-do-linux.AppImage`, or `To-by-do-linux.deb` for Ubuntu 24.04, Debian 13 and later

**What changed**

END
  if [ -z "$last" ]; then
    echo '- The first release'
  else
    git log --no-merges --format='- %s' "v$last..$1" -- "${SHIPPED[@]}" |
      sed -E -e '/^- Version [0-9.]+$/d' -e 's/ *\[([Mm][Aa][Jj]|[Mm][Ii][Nn])[Oo][Rr]\]//g'
  fi
}

manifest() {
  local version=$1 folder=$2 link=$3 update file platforms='{}'
  for update in "${UPDATES[@]}"; do
    file=${update#*=}
    [ -s "$folder/$file.sig" ] || continue
    platforms=$(jq --arg on "${update%%=*}" --arg url "$link/$file" --rawfile signature "$folder/$file.sig" \
      '.[$on] = {url: $url, signature: $signature}' <<<"$platforms")
  done
  jq -n --arg version "$version" --argjson platforms "$platforms" '{version: $version, platforms: $platforms}'
}

is_draft() {
  [ "$(gh release view "$1" --json isDraft --jq .isDraft 2>/dev/null)" = true ]
}

take_back() {
  is_draft "$1" || return 0
  gh release delete "$1" --yes || true
  git push -q origin ":refs/tags/$1" 2>/dev/null || true
}

publish() {
  local version=$1 commit=$2 folder=$3 tag=v$1 released main tip attempt pushed=
  local files=("${ASSETS[@]/#/$folder/}")
  for file in "${files[@]}" "${ASSETS[@]:1}"; do
    case $file in To-by-do-*) file=$folder/$file.sig ;; esac
    [ -s "$file" ] || { echo "::error::$file is missing"; exit 1; }
  done
  if git ls-remote --exit-code origin "refs/tags/$tag" >/dev/null; then
    echo "::error::$tag has already been released"
    exit 1
  fi

  take_back "$tag"
  trap "take_back $tag" EXIT
  notes "$commit" >"$folder/notes.md"
  manifest "$version" "$folder" "https://github.com/$GITHUB_REPOSITORY/releases/download/$tag" >"$folder/latest.json"
  gh release create "$tag" "${files[@]}" "$folder/latest.json" --draft --target main --title "To by do $version" --notes-file "$folder/notes.md"

  released=$(commit_with_version "$commit" "$version")
  for attempt in 1 2 3 4 5; do
    git fetch -q origin main
    main=$(git rev-parse FETCH_HEAD)
    tip=$released
    [ "$main" = "$commit" ] || tip=$(commit_with_version "$main" "$version")
    if git push -q --atomic origin "$tip:refs/heads/main" "$released:refs/tags/$tag"; then
      pushed=yes
      break
    fi
    sleep "$attempt"
  done
  [ -n "$pushed" ] || { echo "::error::Could not push $tag to main"; exit 1; }

  gh release edit "$tag" --draft=false --latest
  trap - EXIT
}

"$@"
