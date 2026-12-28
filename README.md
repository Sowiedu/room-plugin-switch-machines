# Switch machines

Open another Cloudroom computer in one click from the sidebar. On your phone, switch back to the thread you left on each computer.

<img src="docs/sidebar.png" width="306" alt="Switch machines with Laptop selected and Desktop available">

## Install

Inline rename and sync are available in the local 0.3.4 build. The published 0.3.3 release below supports switching only. To use the local build, run `room-cli plugin build` and `room-cli plugin install .` from this checkout on each computer. Keep each installation folder in place.

### Published release

Use Cloudroom 224 or later with Git and npm available. Sign in to the same Cloudroom account on each computer. Check that the computers appear in **Settings → Machines**.

Run this command on **each computer** you want to switch between.

```sh
room-cli plugin install git:https://github.com/Sowiedu/room-plugin-switch-machines.git@v0.3.3
```

Approve the installation in Cloudroom. Plugins run with full access to the local Cloudroom server. You can review the [server entry](server.ts) and [sidebar code](app.tsx) before installing.

## Switch computers

Open the sidebar and select a computer above **New thread**. A check mark shows the current computer. Offline computers are disabled. If Cloudroom lists only the current computer, the switcher stays hidden.

Right-click any computer, including the current one or an offline one, and type directly in its button. Press **Enter** or click away to save. Press **Escape** to cancel. Clear the field and press **Enter** to restore the default. With the keyboard, focus a button and press **F2**.

This changes only the switcher label. By default the switcher uses the name in **Settings → Machines** when available, then the computer name from Cloudroom.

On a phone, open [Cloudroom](https://app.cloudroom.run) and tap a computer in the sidebar. No separate phone install is needed. Reopen the sidebar to check which computers are online.

The mobile site remembers the last thread you left on each computer in that tab. If the thread is unavailable, it opens the most recently read visible thread. If you haven't read any, it chooses the most recently updated one. If the computer has no open threads, you land on **New thread**.

## Sync labels between two computers

Install this version on both computers. Changes stay local until you set up sync. On one computer, set **Plugins → Switch machines → SSH host for name sync** to an existing SSH host alias for the other computer. Leave the setting empty on the other computer. Use a trusted account with noninteractive SSH access.

The receiving computer needs Node.js on its SSH path and the plugin source in `~/.local/share/cloudroom-plugins/room-plugin-switch-machines`. The helper runs from that folder. Both sides save labels under `~/.local/share/cloudroom-plugins/switch-machines-data`.

The plugin sends computer handles, labels, and edit times over SSH. It retries when the connection drops. Offline edits sync when the computers reconnect. If both edit the same label, the later timestamp wins. Clear the SSH host setting to stop syncing. Labels stay on disk.

## Run the tests

Run `npm ci` in a fresh checkout, then run `npm test`. The command builds the plugin with `room-cli` and runs the sync tests and the sidebar rename test. A failed check returns a nonzero exit code.

The sidebar test uses an installed Chromium browser in a temporary profile. If the runner can’t find your browser, set `CHROME_BIN` to its executable path. You don’t need a Cloudroom account or a separate browser driver.

## Compatibility and privacy

The plugin uses Cloudroom’s desktop controls and Cloudroom Connect to match computers to saved machine names and to switch on mobile. It stores thread paths in the tab’s session storage, keyed by computer. It has no analytics or external service of its own.

Tested with Cloudroom 224 on macOS and Windows and with touch emulation on the mobile site. Cloudroom can change the sidebar markup, desktop controls, or Connect endpoints in future versions. If the buttons disappear, use Cloudroom’s built-in computer picker.

To remove the plugin, open **Plugins** in Cloudroom and remove **Switch machines** on each computer.

## License

[MIT](LICENSE)
