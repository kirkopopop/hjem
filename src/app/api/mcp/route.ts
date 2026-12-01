import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticate } from "@/lib/mcp/auth";
import { buildServer } from "@/lib/mcp/server";
import { describeRpc } from "@/lib/mcp/log";

// hjem's MCP endpoint for claude.ai (streamable HTTP, stateless: one server per request,
// which suits serverless). Each request carries Claude's OAuth token for the person.
// Every request writes one "[mcp]" log line (never the token or tool arguments), so
// connection problems show up in Vercel's runtime logs.
async function handle(req: Request) {
  const started = Date.now();
  const rpc = req.method === "POST" ? await describeRpc(req.clone()) : {};
  const line = (fields: Record<string, unknown>) =>
    console.log("[mcp]", JSON.stringify({ http: req.method, ...rpc, ...fields, ms: Date.now() - started }));

  const auth = await authenticate(req);
  if ("response" in auth) {
    line({ status: 401, auth: auth.reason, ...(auth.detail && { claims: auth.detail }) });
    return auth.response;
  }
  try {
    const server = buildServer(auth.sb, auth.userId);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    const res = await transport.handleRequest(req);
    line({ status: res.status, user: auth.userId.slice(0, 8), client: auth.clientId?.slice(0, 8) });
    return res;
  } catch (e) {
    line({ status: 500, user: auth.userId.slice(0, 8), error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

export { handle as GET, handle as POST, handle as DELETE };
