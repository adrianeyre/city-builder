# Getting started

How to run City Builder on your own computer, on macOS, Windows or Linux. To just play, open
**https://city-builder.adrianeyre.co.uk**; nothing needs installing.

[← Back to the README](../README.md)

- [What you need](#what-you-need)
- [macOS](#macos)
- [Windows](#windows)
- [Linux](#linux)
- [Run the game](#run-the-game)
- [Useful URL options](#useful-url-options)
- [Build and preview the production site](#build-and-preview-the-production-site)
- [Running the browser tests](#running-the-browser-tests)
- [Troubleshooting](#troubleshooting)

## What you need

| Tool | Version | Why |
| --- | --- | --- |
| [Git](https://git-scm.com/) | any recent | To clone the repository |
| [Node.js](https://nodejs.org/) | **26.13.1** or newer (pinned in [`.node-version`](../.node-version)) | Runs Vite, the build scripts and the tests. The scripts in `scripts/` are TypeScript run directly by Node, so older versions will not work |
| [pnpm](https://pnpm.io/) | **12.23.0** (pinned in `packageManager` in [`package.json`](../package.json)) | The package manager. npm and Yarn are not supported: the lockfile is `pnpm-lock.yaml` |
| A modern browser | Chrome, Edge, Firefox or Safari | The game draws with WebGL (PixiJS) and runs the simulation in a Web Worker |

Every other dependency (Vite, Svelte, PixiJS, sharp, Playwright, the KTX2 encoder) is installed by
`pnpm install`. sharp downloads a prebuilt binary for your platform, so no C++ toolchain is needed.

A Node version manager that reads `.node-version` is the easiest way to get the right Node. The
steps below use [fnm](https://github.com/Schniz/fnm), which works on all three systems; nvm, Volta
or mise work too.

## macOS

1. Install [Homebrew](https://brew.sh/) if you do not have it, then Git and fnm:

   ```sh
   brew install git fnm
   ```

2. Let fnm switch Node when you enter the project. Add this line to `~/.zshrc` (the default shell)
   and open a new terminal:

   ```sh
   eval "$(fnm env --use-on-cd)"
   ```

3. Clone the repository and install Node from `.node-version`:

   ```sh
   git clone https://github.com/adrianeyre/city-builder.git city-builder
   cd city-builder
   fnm install        # reads .node-version
   fnm use
   node --version     # v26.13.1 or newer
   ```

4. Install pnpm 12 and the project's packages:

   ```sh
   npm install --global pnpm@12.23.0
   pnpm install
   ```

Then [run the game](#run-the-game).

## Windows

These steps use PowerShell on Windows 10 or 11. (Alternatively, follow the [Linux](#linux) steps
inside [WSL 2](https://learn.microsoft.com/windows/wsl/install); every script works there
unchanged.)

1. Install Git and fnm with `winget` (built into Windows), then close and reopen PowerShell:

   ```powershell
   winget install --id Git.Git -e
   winget install --id Schniz.fnm -e
   ```

2. Let fnm switch Node when you enter the project. Open your PowerShell profile
   (`notepad $PROFILE`, creating the file if asked), add this line, save it and open a new
   PowerShell window:

   ```powershell
   fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression
   ```

3. Keep Unix line endings. Prettier (run by `pnpm lint`) expects LF, and Git for Windows converts
   to CRLF by default, so turn that off before cloning:

   ```powershell
   git config --global core.autocrlf false
   ```

4. Clone the repository and install Node from `.node-version`:

   ```powershell
   git clone https://github.com/adrianeyre/city-builder.git city-builder
   cd city-builder
   fnm install
   fnm use
   node --version
   ```

5. Install pnpm 12 and the project's packages:

   ```powershell
   npm install --global pnpm@12.23.0
   pnpm install
   ```

**Scripts that set environment variables.** `pnpm soak` and `pnpm bench` start with Unix-style
variables (`SOAK_MINUTES=30 …`, `BENCH=true …`), which PowerShell and `cmd` do not understand.
Run them from WSL or Git Bash, or tell pnpm to use Git Bash for scripts:

```powershell
pnpm config set script-shell "C:\Program Files\Git\bin\bash.exe"
```

`scripts/update-reference-screenshots.sh` is a Bash script meant for Docker; see
[Development](development.md#reference-screenshots).

Then [run the game](#run-the-game).

## Linux

These steps work on Ubuntu, Debian, Fedora, Arch and most other distributions.

1. Install Git and curl with your package manager, for example:

   ```sh
   sudo apt install git curl unzip      # Debian and Ubuntu
   sudo dnf install git curl unzip      # Fedora
   ```

2. Install fnm, then let it switch Node when you enter the project (add the second line to
   `~/.bashrc`, or `~/.zshrc` for zsh, and open a new terminal):

   ```sh
   curl -fsSL https://fnm.vercel.app/install | bash
   eval "$(fnm env --use-on-cd)"
   ```

3. Clone the repository and install Node from `.node-version`:

   ```sh
   git clone https://github.com/adrianeyre/city-builder.git city-builder
   cd city-builder
   fnm install
   fnm use
   node --version
   ```

4. Install pnpm 12 and the project's packages:

   ```sh
   npm install --global pnpm@12.23.0
   pnpm install
   ```

Then [run the game](#run-the-game).

## Run the game

On every system:

```sh
pnpm dev
```

This validates the data files (`pnpm data:check`), packs the sprites into the texture atlas
(`pnpm atlas`) and starts the Vite dev server. Open **http://localhost:5184** in your browser.
Edits to the source reload the page.

The first atlas build encodes every sprite to KTX2 and can take several minutes; later runs skip
it while the sprites are unchanged. To get going faster, skip the KTX2 encode (the game then loads
the WebP atlas instead):

```sh
ATLAS_KTX2=off pnpm dev                       # macOS, Linux, WSL, Git Bash
$env:ATLAS_KTX2 = "off"; pnpm dev             # PowerShell
```

The first visit shows the intro page; choose **Start a new city**. Press `Esc` to cancel a tool,
`Space` to pause, and see [Controls](controls.md) for the rest, or [How to play](how-to-play.md)
for the rules.

Stop the server with `Ctrl+C`.

## Useful URL options

Add these to the address, for example `http://localhost:5184/?seed=1234&size=128`:

| Option | Effect |
| --- | --- |
| `seed=<number>` | Start a new city from this map seed (the same seed always makes the same map) |
| `size=64`, `128` or `256` | Map size in tiles |
| `mode=sandbox` | Sandbox mode: unlimited money and everything unlocked |
| `disasters=0` or `1` | Turn random disasters off or on |
| `monster=0` or `1` | Turn the chaos monster off or on |
| `scenario=<id>` | Start a scenario from [`src/data/scenarios.ts`](../src/data/scenarios.ts) |
| `scene=reference` | Build the fixed reference city used by the screenshot test (map only, no interface) |
| `scene=depth` | The depth-sorting test scene (dev builds and PR previews only) |

A shared link (the **Share** button) carries `seed`, `size`, `mode`, `disasters` and `monster`.

## Build and preview the production site

```sh
pnpm build      # data check, atlas, then a production build in dist/
pnpm preview    # serves dist/ at http://localhost:5184
```

The build also contains the static landing page at `/about/`. `pnpm budgets` checks `dist/`
against the load budgets in [performance-budget.md](performance-budget.md).

## Running the browser tests

The Playwright tests run against the production build. Install the Chromium they use once:

```sh
pnpm exec playwright install chromium            # macOS and Windows
pnpm exec playwright install --with-deps chromium # Linux (also installs system libraries)
```

Then:

```sh
pnpm build
pnpm e2e
```

The tests start `vite preview` on port 5184 themselves and launch Chromium headless and muted.
See [Development](development.md#tests) for the other test suites.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Port 5184 is in use` | Another dev server (perhaps another checkout) is running. Stop it, or run `pnpm exec vite --port 5185`. When running `pnpm e2e` locally, Playwright reuses a server already on 5184, so make sure it is this checkout's |
| `ERR_PNPM_BAD_PM_VERSION` or a lockfile warning | Use pnpm 12.23.0: `npm install --global pnpm@12.23.0` |
| `SyntaxError` from a file in `scripts/`, or `Unsupported engine` | Node is too old. Run `fnm use` in the project folder and check `node --version` |
| `pnpm lint` reports every file on Windows | Line endings were converted to CRLF. Set `git config --global core.autocrlf false`, then re-clone (or run `pnpm format`) |
| `'SOAK_MINUTES' is not recognized` on Windows | See [scripts that set environment variables](#windows) |
| The map is black or the game will not start | The browser needs WebGL. Turn on hardware acceleration, or try another browser |
| Playwright says the browser is missing | Run `pnpm exec playwright install chromium` (add `--with-deps` on Linux) |
