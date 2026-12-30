<p align="center">
  <a href="media/to-by-do.mp4"><img src="media/to-by-do.gif" width="100%" alt="A pile of tasks lands in four boxes: important or not, due soon or later. One is dragged to another box, Clean up swipes some away, and Archive shrinks the whole list into the sidebar."></a>
</p>

<h1 align="center">To by do</h1>

<p align="center">A to-do list that stays small.</p>

<p align="center">
  <a href="https://github.com/josiahsrc/to-by-do/releases/latest/download/To-by-do-mac.dmg"><img src="media/download-mac.svg" height="50" alt="Download for macOS"></a>
  <a href="https://github.com/josiahsrc/to-by-do/releases/latest/download/To-by-do-windows.exe"><img src="media/download-windows.svg" height="50" alt="Download for Windows"></a>
  <a href="https://github.com/josiahsrc/to-by-do/releases/latest/download/To-by-do-linux.AppImage"><img src="media/download-linux.svg" height="50" alt="Download for Linux"></a>
</p>

<p align="center"><sub>Free and open source. The Mac app needs macOS 15 or later. <a href="https://github.com/josiahsrc/to-by-do/releases">Other versions</a></sub></p>

- **Boards.** Keep separate lists for work, home or anything else. + adds one; its ⋯ menu renames it, deletes it or shows its archive.
- **Four boxes.** Everything is important or not, due soon or later. Drag to change your mind, or drag an item onto another board to move it there. That works from the archive too.
- **Notes.** Open any item as a full page with bullets, sublists, checkboxes and pictures. Download saves it as a PDF.
- **Clean.** Archive everything checked off and keep the rest.
- **Prune.** One card at a time: ← removes it, → keeps it.
- **Archive.** Put the whole list in the board's archive and start an empty one.
- **Delete.** Right-click any item, board or archived list.
- **Undo.** ⌘Z takes back any of it until you quit.

Your lists stay on your computer. There is no account. When a new version is out, a button appears at the bottom left; click it to update.

## Opening it the first time

The app isn't signed by a registered developer yet, so Mac and Windows stop it once.

- **Mac:** try to open it, then go to System Settings > Privacy & Security > **Open Anyway**.
- **Windows:** click **More info** > **Run anyway**.
- **Linux:** make the file executable, then open it.

## More

<details>
<summary>Shortcuts</summary>
<br>

On Windows and Linux, use Ctrl in place of ⌘ and Alt in place of ⌥.

| Keys | Action |
| ---- | ------ |
| ⌘N | New item |
| ⇧⌘K | Clean |
| ⌘K | Prune |
| ⇧⌘A | Archive |
| ⌘Z, ⇧⌘Z | Undo, redo |
| ⌘W, ⌘Q | Quit |
| ↑ ↓ | Move between items, once one is focused |
| Return, Space, Delete | Open, check off or delete the focused item |
| ⌥ and an arrow | Move the focused item to another box |

In an item's notes:

| Type | To get |
| ---- | ------ |
| `-` and a space | A bullet |
| `[]` and a space | A checkbox |
| Tab, ⇧Tab | A sublist, or back out |
| ⌘B, ⌘I | Bold, italic |
| Paste or drop a picture | The picture |
| Esc | Back to your lists |

Paste several lines into **Add** to make one item per line. On Windows and Linux, closing the window also quits the app.

</details>

<details>
<summary>Where your lists are saved</summary>
<br>

Changes save on their own to `matrices.json`, in this folder:

| System | Folder |
| ------ | ------ |
| macOS | `~/Library/Application Support/com.josiahsaunders.tobydo` |
| Windows | `%APPDATA%\com.josiahsaunders.tobydo` |
| Linux | `~/.local/share/com.josiahsaunders.tobydo` |

`matrices.backup.json` beside it is a copy from the last time the app opened. Pictures are in the `images` folder.

</details>

<details>
<summary>Build it yourself</summary>
<br>

You need Node and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system, including Rust.

```sh
npx @tauri-apps/cli@2 dev
npx @tauri-apps/cli@2 build
```

`dev` runs it from source. `build` puts the finished app in `src-tauri/target/release/bundle/`.

- `ui/`: the interface, in plain HTML, CSS and JavaScript with no build step
- `src-tauri/`: the Rust app, meaning the window, the menus and saving to disk. Run `cargo test` there for the storage tests.
- `tests/`: checks for the interface, in Chrome's and Safari's engines
- `wireframe/index.html`: the same interface in a browser with sample tasks
- `media/source/`: how the video is made

</details>

[MIT license](LICENSE)
