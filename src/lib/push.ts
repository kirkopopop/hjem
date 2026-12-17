import { supabase } from "@/lib/supabase/client";

/** Habit reminders on this device. "install": an iPhone that needs hjem on its Home Screen first. */
export type PushState = "on" | "off" | "blocked" | "install" | "unsupported";

const wantedKey = (userId: string) => `hjem-reminders-${userId}`;

function wants(userId: string) {
  try {
    return localStorage.getItem(wantedKey(userId)) === "1";
  } catch {
    return false;
  }
}
function setWants(userId: string, on: boolean) {
  try {
    if (on) localStorage.setItem(wantedKey(userId), "1");
    else localStorage.removeItem(wantedKey(userId));
  } catch {}
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** The service worker, registered by RegisterSW in production only. */
const worker = async () => (supported() ? ((await navigator.serviceWorker.getRegistration()) ?? null) : null);

export async function pushState(userId: string): Promise<PushState> {
  if (!supported()) return /iPhone|iPad/.test(navigator.userAgent) ? "install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const sub = await (await worker())?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  const { data } = await supabase().from("push_devices").select("endpoint").eq("user_id", userId).eq("endpoint", sub.endpoint).maybeSingle();
  return data ? "on" : "off";
}

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Signs this browser up and saves its address. Needs permission already given. */
async function subscribe(): Promise<string> {
  const reg = (await worker()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  const { data, error } = await supabase().functions.invoke("habit-reminders/key", { method: "POST" });
  if (error) throw error;
  // Start clean: an address the push service has dropped would otherwise be handed out again.
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(data.key) });
  const { p256dh, auth } = sub.toJSON().keys!;
  const saved = await supabase().rpc("save_push_device", { p_endpoint: sub.endpoint, p_p256dh: p256dh, p_auth: auth });
  if (saved.error) {
    await sub.unsubscribe();
    throw saved.error;
  }
  return sub.endpoint;
}

/** Call straight from a tap: browsers only ask for permission then. Ends with a real test notification. */
export async function turnOnPush(userId: string): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const endpoint = await subscribe();
  setWants(userId, true);
  const { error } = await supabase().functions.invoke("habit-reminders/test", { body: { endpoint } });
  if (error) throw error;
  return "on";
}

/** Also on sign-out: the next person on this device must not get your reminders. */
export async function turnOffPush(userId: string): Promise<void> {
  setWants(userId, false);
  const sub = await (await worker())?.pushManager.getSubscription();
  if (!sub) return;
  await supabase().from("push_devices").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

let healed = false;
/** Browsers replace the address now and then. If reminders were on here, quietly sign up again. */
export async function keepPush(userId: string): Promise<void> {
  if (healed || !wants(userId)) return;
  healed = true;
  try {
    if ((await pushState(userId)) === "off" && Notification.permission === "granted") await subscribe();
  } catch {}
}
