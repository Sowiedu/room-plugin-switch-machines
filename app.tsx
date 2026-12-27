import { useEffect, useState } from "react";
import { definePluginApp, experimental_useSidebarThreads, type PluginSidebarThread, useRoomNavigate, useSdk } from "@cloudroom-dev/plugin-sdk/app";
import "./app.css";

// Cloudroom 224 exposes these on desktop windows only.
type Computer = { name: string; handle: string; online: boolean; self: boolean; hostId?: string | null };
type Info = { computers?: { list: Computer[]; viewing: string | null } };
interface Desktop {
  getInfo(): Promise<Info>;
  onChange(listener: (info: Info) => void): () => void;
  openComputer(handle: string): Promise<void>;
  refreshComputers?(): void;
}

const phone = location.origin === "https://app.cloudroom.run";
const lastThread = "switch-machines:last:";
const pending = "switch-machines:resume";

function threadToResume(threads: readonly PluginSidebarThread[], saved: string) {
  let recent: PluginSidebarThread | undefined;
  for (const thread of threads) {
    if (thread.isHidden || thread.isArchived) continue;
    if (thread.href === saved) return thread;
    const read = thread.lastReadAt ?? 0;
    const bestRead = recent?.lastReadAt ?? 0;
    if (!recent || read > bestRead || (read === bestRead && thread.updatedAt > recent.updatedAt)) {
      recent = thread;
    }
  }
  return recent;
}

// A thread belongs to its server. Only navigate after the destination sidebar is ready.
function ResumeThread({ done }: { done: () => void }) {
  const { status, threads } = experimental_useSidebarThreads();
  const navigate = useRoomNavigate();
  useEffect(() => {
    if (status === "loading") return;
    const saved = sessionStorage.getItem(pending);
    sessionStorage.removeItem(pending);
    done();
    if (saved === null || location.pathname !== "/" || status !== "ready") return;
    const target = threadToResume(threads, saved);
    if (target) navigate.toThread(target.id, { replace: true });
  }, [status, threads, navigate, done]);
  return null;
}

export default definePluginApp(app => {
  if (phone && sessionStorage.getItem(pending) !== null) {
    app.slots.experimental_appOverlay({
      id: "resume-thread",
      component: function Resume() {
        const [active, setActive] = useState(true);
        return active ? <ResumeThread done={() => setActive(false)} /> : null;
      },
    });
  }
  app.slots.experimental_appOverlay({
    id: "machine-switcher",
    component: function MachineSwitcher() {
      const sdk = useSdk();
      useEffect(() => {
        const desktop = (window as Window & { roomDesktop?: Desktop }).roomDesktop;
        if (!phone && (!desktop?.openComputer || !desktop.getInfo || !desktop.onChange)) return;
        const controller = new AbortController();
        const dispose = mount(controller.signal, sdk, phone ? undefined : desktop);
        return () => {
          controller.abort();
          dispose();
        };
      }, [sdk]);
      return null;
    },
  });
});

// Keep the native navigation and its shortcuts. The SDK only offers full replacement.
const sidebar = 'nav[aria-label="Sidebar navigation"], [data-testid="sidebar-navigation-region"]';

// Cloudroom Connect uses these same-origin actions in its own computer picker.
async function connect(path: string, body: unknown, signal: AbortSignal) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error("Cloudroom Connect request failed");
  return response;
}

function mount(signal: AbortSignal, sdk: ReturnType<typeof useSdk>, desktop?: Desktop) {
  const section = document.createElement("section");
  section.className = "cr-switch-machines";
  section.setAttribute("aria-label", "Switch machines");
  const heading = document.createElement("h2");
  heading.textContent = "Switch machines";
  const buttons = document.createElement("div");
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  section.append(heading, buttons, status);

  // Settings renames a host. Desktop and Connect still report its computer name.
  let latest: Info = {};
  let primaryHostId: string | null = null;
  let hostNames = new Map<string, string>();
  let linkedHosts = new Map<string, string>();
  let revision = 0;
  async function refreshNames() {
    const request = ++revision;
    try {
      const [primary, hosts] = await Promise.all([
        primaryHostId ?? sdk.system.config({ signal }).then(config => config.primaryHostId),
        sdk.hosts.list({ signal }),
      ]);
      if (signal.aborted || request !== revision) return;
      primaryHostId = primary;
      hostNames = new Map(hosts.map(host => [host.id, host.name]));
      render();
      const known = new Set([primary, ...linkedHosts.values()]);
      if (desktop && hosts.some(host => !known.has(host.id))) {
        // Desktop omits host IDs. Connect supplies the link for enrolled computers.
        const computers = await listComputers();
        if (signal.aborted || request !== revision) return;
        linkedHosts = new Map(computers.flatMap(c => c.hostId ? [[c.handle, c.hostId]] : []));
        render();
      }
    } catch {
      // Keep the last names if the server is unreachable.
    }
  }

  async function listComputers(): Promise<Computer[]> {
    const response = await connect("/api/v1/plugins/connect/rpc/macs", null, signal);
    return (await response.json()).result.macs;
  }

  // Refresh when the phone drawer opens or the app returns to the foreground.
  let currentNav: Element | null = null;
  async function refresh() {
    if (desktop || !currentNav || document.hidden) return;
    try {
      update({ computers: { list: await listComputers(), viewing: null } });
    } catch {
      // Keep the last known list if the phone temporarily loses its connection.
    }
  }

  const observer = new MutationObserver(place);
  function place() {
    observer.disconnect();
    if (signal.aborted) return;
    const nav = document.querySelector(sidebar);
    if (!nav) {
      currentNav = null;
      // The drawer can mount inside an existing layout after the previous one leaves.
      observer.observe(document.body, { childList: true, subtree: true });
      return;
    }
    const panel = desktop ? null : nav.closest<HTMLElement>('[data-sidebar="panel"]');
    const visible = panel?.dataset.state === "closed" ? null : nav;
    const opened = visible && visible !== currentNav;
    currentNav = visible;
    if (!buttons.childElementCount) section.remove();
    else if (nav.firstChild !== section) nav.prepend(section);

    // Once mounted, ignore changes inside chats and watch only the sidebar's ancestors.
    for (let node: Element | null = nav; node; node = node.parentElement) {
      observer.observe(node, node === panel
        ? { childList: true, attributeFilter: ["data-state"] }
        : { childList: true });
    }
    if (opened) void refresh();
  }

  let currentMachine: string | undefined;
  async function switchTo({ name, handle }: Computer) {
    if (section.ariaBusy === "true") return;
    section.ariaBusy = "true";
    status.textContent = "Opening " + name + "…";
    try {
      if (desktop) {
        await desktop.openComputer(handle);
      } else {
        await connect("/__mac", { handle }, signal);
        if (currentMachine && location.pathname.includes("/threads/")) {
          sessionStorage.setItem(lastThread + currentMachine, location.pathname);
        }
        sessionStorage.setItem(pending, sessionStorage.getItem(lastThread + handle) ?? "");
        location.replace("/");
        return;
      }
      status.textContent = "";
    } catch {
      status.textContent = "Couldn’t open " + name + ". Try again.";
      desktop?.refreshComputers?.();
      void refresh();
    } finally {
      section.ariaBusy = null;
    }
  }

  let lastList = "";
  function update(info: Info) {
    latest = info;
    render();
  }
  function render() {
    if (signal.aborted) return;
    const { list: computers = [], viewing = null } = latest.computers ?? {};
    currentMachine = computers.find(c => c.self)?.handle;
    const current = viewing ?? currentMachine;
    // Match stale registrations by their original Cloudroom names, before applying aliases.
    const names = new Set(computers.filter(c => c.self || c.online).map(c => c.name));
    const list = computers.filter(({ handle, self, online, name }) => {
      if (handle !== current && !self && !online && names.has(name)) return false;
      names.add(name);
      return true;
    }).map(computer => {
      const hostId = computer.handle === current ? primaryHostId : computer.hostId ?? linkedHosts.get(computer.handle);
      const name = hostId && hostNames.get(hostId);
      return name ? { ...computer, name } : computer;
    });
    const key = JSON.stringify([viewing, list]);
    if (key === lastList) return;
    lastList = key;

    const focused = buttons.querySelector<HTMLButtonElement>(":focus")?.value;
    buttons.replaceChildren();
    for (const computer of list) {
      const { name, handle, self, online } = computer;
      const active = handle === current;
      const offline = !active && !self && !online;
      const button = document.createElement("button");
      button.type = "button";
      button.value = handle;
      button.disabled = active || offline;
      if (active) button.ariaCurrent = "true";
      button.title = active ? name + " (current)" : offline ? name + " (offline)" : "Switch to " + name;
      const label = document.createElement("span");
      label.textContent = name;
      button.append(label);
      if (offline) {
        const hint = document.createElement("small");
        hint.textContent = "Offline";
        button.append(hint);
      }
      button.onclick = () => switchTo(computer);
      buttons.append(button);
      if (focused === handle) button.focus({ preventScroll: true });
    }
    if (buttons.childElementCount === 1 && buttons.querySelector("[aria-current]")) buttons.replaceChildren();
    place();
  }

  const stopNames = sdk.subscribe({
    event: "host:changed",
    callback: ({ changes }) => {
      // Cloudroom 224 also sends host-connected after a successful rename.
      if (changes.includes("host-connected") || changes.includes("host-disconnected")) void refreshNames();
    },
  });
  const stopConnection = sdk.subscribe({
    event: "realtime:connection",
    callback: ({ reconnected }) => { if (reconnected) void refreshNames(); },
  });
  void refreshNames();
  const unsubscribe = desktop?.onChange(update);
  if (desktop) {
    void desktop.getInfo().then(update).catch(() => {
      if (!signal.aborted) desktop.refreshComputers?.();
    });
    desktop.refreshComputers?.();
  } else {
    document.addEventListener("visibilitychange", refresh, { signal });
    window.addEventListener("online", refresh, { signal });
    place();
  }
  return () => {
    stopNames();
    stopConnection();
    unsubscribe?.();
    observer.disconnect();
    section.remove();
  };
}
