# Freya

[简体中文](README.md)

Freya is a single-user notebook and task list. Drag the 3D cloud to rotate it, scroll to zoom, and select a card to read a note. Lines connect notes with common tags. Category tabs come from the notes themselves, so renaming a tab updates its notes.

![Open tasks with category labels](screenshots/tasks-en.png)

The screenshot translates the Chinese interface into English for this guide. The task list sorts open items by deadline and completed items by completion time. Open an item to see its notes or edit its due date and time.

## Development

Install Bun 1.4 and run these commands from the repository root.

```sh
bun install
bun dev
```

Open [the web client](http://localhost:5173). Vite proxies API requests to the Bun server on port 29000. Development uses a local `data.db` in the repository. An empty notebook starts with sample notes.

## Running a personal instance

Run `bun run typecheck` and `bun run build`, then `bun start` to serve the built client and API together at [localhost](http://127.0.0.1:29000). To distribute a standalone executable, run `bun run build:sea`.

The server listens on loopback by default. Use `--host`, `--port` and `--data-dir` to change the defaults. The normal data directory is `$XDG_DATA_HOME/freya` or `~/.local/share/freya`. Back up the SQLite database before migrating data. To bring in old tasks, run `freya import-todos --from /path/to/todos.db` against an empty task list.

Freya has no built-in authentication. Protect remote access with an authenticated reverse proxy. HTTPS or localhost is required to install the PWA and cache the app for offline reading.

See [Contributing](CONTRIBUTING.md) and the [MIT license](LICENSE).
