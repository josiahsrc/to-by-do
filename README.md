# To by do

A to-do list that stays small. Everything you have to do goes into one 2×2:

|               | Important | Not important |
| ------------- | --------- | ------------- |
| **Due soon**  |           |               |
| **Due later** |           |               |

- Click an item to add details. Drag it to move it between boxes.
- **Clean up** goes through the list one item at a time: ← removes it, → keeps it.
- **Archive** puts the whole matrix in the sidebar and starts an empty one.
- ⌘Z undoes any of it.

A Mac app written in Rust with [Tauri](https://tauri.app). It needs macOS 15 or later; the fades at the edges of long lists need macOS 26.

## Install

There is no download yet. With [Rust](https://rustup.rs) and Node installed:

```sh
npx @tauri-apps/cli@2 build
cp -R "src-tauri/target/release/bundle/macos/To by do.app" /Applications/
```

## Shortcuts

| Keys | Action |
| ---- | ------ |
| ⌘N | New item |
| ⌘K | Clean up |
| ⇧⌘A | Archive |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘W, ⌘Q | Quit |
| ↑ ↓ | Move between items, once one is focused |
| Return, Space, Delete | Open, check off or delete the focused item |
| ⌥ and an arrow | Move the focused item to another box |

Pasting several lines into **Add** makes one item per line.

## Your data

Everything stays on your computer, in `~/Library/Application Support/com.josiahsaunders.tobydo/matrices.json`. It saves as you type. `matrices.backup.json` beside it is a copy from the last time the app opened.

## Code

- `ui/`: the interface, in plain HTML, CSS and JavaScript with no build step
- `src-tauri/`: the Rust app, meaning the window, the menus and saving to disk
- `wireframe/index.html`: the same interface in a browser with sample tasks

Run `cargo test` in `src-tauri` for the storage tests, and `npx @tauri-apps/cli@2 dev` to run the app from source.

## License

MIT
