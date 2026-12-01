// What a JSON-RPC request body asks for, for the "[mcp]" log line: method names and the
// tool name only. Tool arguments are never logged (they hold household data).

type Rpc = { method?: unknown; params?: { name?: unknown; protocolVersion?: unknown; clientInfo?: { name?: unknown; version?: unknown } } };

export async function describeRpc(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { rpc: "unparseable" };
  }
  const msgs = (Array.isArray(body) ? body : [body]) as Rpc[];
  const out: Record<string, unknown> = {
    rpc: msgs.map((m) => (typeof m?.method === "string" ? m.method : "response")).join(","),
  };
  const call = msgs.find((m) => m?.method === "tools/call");
  if (typeof call?.params?.name === "string") out.tool = call.params.name;
  const init = msgs.find((m) => m?.method === "initialize");
  if (init?.params) {
    out.protocol = init.params.protocolVersion;
    out.clientInfo = [init.params.clientInfo?.name, init.params.clientInfo?.version].filter(Boolean).join("/");
  }
  return out;
}
