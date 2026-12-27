# Switch machines

Open another Cloudroom computer in one click from the sidebar. On your phone, switch back to the thread you left on each computer.

<img src="docs/sidebar.png" width="306" alt="Switch machines with Laptop selected and Desktop available">

## Install

Use Cloudroom 224 or later with Git and npm available. Sign in to the same Cloudroom account on each computer. Check that the computers appear in **Settings → Machines**.

Run this command on **each computer** you want to switch between.

```sh
room-cli plugin install git:https://github.com/Sowiedu/room-plugin-switch-machines.git@v0.3.3
```

Approve the installation in Cloudroom. Plugins run with full access to the local Cloudroom server. You can review the [server entry](server.ts) and [sidebar code](app.tsx) before installing.

## Switch computers

Open the sidebar and select a computer above **New thread**. A check mark shows the current computer. Offline computers are disabled. If Cloudroom lists only the current computer, the switcher stays hidden.

When you rename the current computer or a linked machine in **Settings → Machines**, the sidebar updates immediately. Each computer keeps its own names, so the labels can change when you switch. Computers without a matching machine in Settings keep their Cloudroom name.

On a phone, open [Cloudroom](https://app.cloudroom.run) and tap a computer in the sidebar. No separate phone install is needed. Reopen the sidebar to check which computers are online.

The mobile site remembers the last thread you left on each computer in that tab. If the thread is unavailable, it opens the most recently read visible thread. If you haven't read any, it chooses the most recently updated one. If the computer has no open threads, you land on **New thread**.

## Compatibility and privacy

The plugin uses Cloudroom’s desktop controls and Cloudroom Connect to match computers to saved machine names and to switch on mobile. It stores thread paths in the tab’s session storage, keyed by computer. It has no analytics or external service of its own.

Tested with Cloudroom 224 on macOS and Windows and with touch emulation on the mobile site. Cloudroom can change the sidebar markup, desktop controls, or Connect endpoints in future versions. If the buttons disappear, use Cloudroom’s built-in computer picker.

To remove the plugin, open **Plugins** in Cloudroom and remove **Switch machines** on each computer.

## License

[MIT](LICENSE)
