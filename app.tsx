import { useEffect, useState } from "react";
import { definePluginApp, experimental_useSidebarThreads, type PluginSidebarThread, useRoomNavigate } from "@cloudroom-dev/plugin-sdk/app";
import "./app.css";

// Cloudroom 224 exposes these on desktop windows only.
type Computer = { name: string; handle: string; online: boolean; self: boolean };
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
  app.contentScripts.register({
    id: "machine-switcher",
    mount({ signal }) {
      if (phone) return mount(signal);
      const desktop = (window as Window & { roomDesktop?: Desktop }).roomDesktop;
      if (!desktop?.openComputer || !desktop.getInfo || !desktop.onChange) return;
      return mount(signal, desktop);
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

function mount(signal: AbortSignal, desktop?: Desktop) {
  const section = document.createElement("section");
  section.className = "cr-switch-machines";
  section.setAttribute("aria-label", "Switch machines");
  const heading = document.createElement("h2");
  heading.textContent = "Switch machines";
  const buttons = document.createElement("div");
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  section.append(heading, buttons, status);

  // Refresh when the phone drawer opens or the app returns to the foreground.
  let currentNav: Element | null = null;
  async function refresh() {
    if (desktop || !currentNav || document.hidden) return;
    try {
      const response = await connect("/api/v1/plugins/connect/rpc/macs", null, signal);
      const { result } = await response.json();
      update({ computers: { list: result.macs, viewing: null } });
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
  function update({ computers }: Info) {
    if (signal.aborted) return;
    const { list = [], viewing = null } = computers ?? {};
    currentMachine = list.find(c => c.self)?.handle;
    const key = JSON.stringify([viewing, list]);
    if (key === lastList) return;
    lastList = key;

    // Match Cloudroom's handling of stale registrations with the same name.
    const names = new Set(list.filter(c => c.self || c.online).map(c => c.name));
    const focused = buttons.querySelector<HTMLButtonElement>(":focus")?.value;
    buttons.replaceChildren();
    for (const computer of list) {
      const { name, handle, self, online } = computer;
      const active = viewing === null ? self : handle === viewing;
      const offline = !active && !self && !online;
      if (offline && names.has(name)) continue;
      names.add(name);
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
    unsubscribe?.();
    observer.disconnect();
    section.remove();
  };
}
