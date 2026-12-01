import { describe, expect, it } from "vitest";
import { describeRpc } from "./log";

const post = (body: unknown) => new Request("https://x/api/mcp", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

describe("describeRpc", () => {
  it("names the tool but never logs its arguments", async () => {
    const out = await describeRpc(post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_wish", arguments: { title: "Secret gift for Tania" } } }));
    expect(out).toEqual({ rpc: "tools/call", tool: "add_wish" });
    expect(JSON.stringify(out)).not.toContain("Secret");
  });

  it("records protocol version and client on initialize", async () => {
    const out = await describeRpc(post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "claude-ai", version: "1.0" } } }));
    expect(out).toEqual({ rpc: "initialize", protocol: "2025-06-18", clientInfo: "claude-ai/1.0" });
  });

  it("handles batches, notifications and junk", async () => {
    expect(await describeRpc(post([{ method: "notifications/initialized" }, { method: "tools/list", id: 2 }]))).toEqual({ rpc: "notifications/initialized,tools/list" });
    expect(await describeRpc(post("not json"))).toEqual({ rpc: "unparseable" });
  });
});
