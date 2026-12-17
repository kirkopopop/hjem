// Makes the app installable and shows habit reminders. Data always comes live
// from the network so both phones and the wall tablet stay in sync.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

// Sent by the habit-reminders function: { title, body, tag, check?: { habit, dose, day } }
self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(m.title || "hjem", {
      body: m.body,
      tag: m.tag,
      icon: "/icons/icon-192-v2.png",
      badge: "/icons/badge-96.png",
      data: { check: m.check },
      // iPhone shows no buttons; there a tap opens the app.
      actions: m.check ? [{ action: "check", title: "Mark done" }] : [],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { check } = event.notification.data || {};
  event.waitUntil(
    (async () => {
      if (event.action === "check" && check) {
        const res = await fetch("/api/habits/check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(check),
          redirect: "manual",
        }).catch(() => null);
        if (res && res.ok) return;
        // Signed out or offline: open the app instead, so the tap is not lost silently.
      }
      const [open] = await self.clients.matchAll({ type: "window" });
      if (open) {
        await open.focus();
        if (new URL(open.url).pathname !== "/home") await open.navigate("/home").catch(() => {});
      } else await self.clients.openWindow("/home");
    })(),
  );
});
