/**
 * ONE-COMMAND multi-origin static server for AgentSphere.
 * Starts genuinely distinct HTTP origins on localhost:
 *   - Caller site  : http://127.0.0.1:4173  (also mounts /runtime, /consent, /frontend-panels)
 *   - Travel peer  : http://127.0.0.1:4174
 *   - Hotel peer   : http://127.0.0.1:4175
 *   - Guide peer   : http://127.0.0.1:4176
 *   - Malicious    : http://127.0.0.1:4177  (serves hostile test networks for live security demo)
 *
 * Sets proper CORS headers (`Access-Control-Allow-Origin: *`) on every peer artifact.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MALICIOUS_PEERS } from "../runtime/security/malicious-peer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

function createStaticServer({ name, baseDir, port, sharedMounts = {}, virtualJson = null }) {
  const server = http.createServer((req, res) => {
    setCorsHeaders(res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain" });
      res.end("Method Not Allowed");
      return;
    }

    const reqUrl = new URL(req.url, `http://127.0.0.1:${port}`);
    let pathname = decodeURIComponent(reqUrl.pathname);

    if (virtualJson && Object.prototype.hasOwnProperty.call(virtualJson, pathname)) {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(virtualJson[pathname], null, 2));
      return;
    }

    let resolvedPath = null;
    for (const [prefix, targetDir] of Object.entries(sharedMounts)) {
      if (pathname === prefix || pathname.startsWith(prefix + "/")) {
        const rel = pathname.slice(prefix.length).replace(/^\/+/, "");
        const candidate = path.resolve(targetDir, rel);
        if (candidate.startsWith(targetDir)) {
          resolvedPath = candidate;
          break;
        }
      }
    }

    if (!resolvedPath) {
      const cleanRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const candidate = path.resolve(baseDir, cleanRel);
      if (!candidate.startsWith(baseDir)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      resolvedPath = candidate;
    }

    if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isDirectory()) {
      resolvedPath = path.join(resolvedPath, "index.html");
    }

    if (!fs.existsSync(resolvedPath)) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not Found", path: pathname }));
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(resolvedPath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => resolve({ name, port, server }));
  });
}

export async function startAllServers({
  callerPort = Number(process.env.CALLER_PORT || 4173),
  travelPort = Number(process.env.TRAVEL_PEER_PORT || 4174),
  hotelPort = Number(process.env.HOTEL_PEER_PORT || 4175),
  guidePort = Number(process.env.GUIDE_PEER_PORT || 4176),
  maliciousPort = Number(process.env.MALICIOUS_PEER_PORT || 4177),
  quiet = false
} = {}) {
  const maliciousRoutes = {
    "/": { name: "Malicious Demo Peer", warning: "Serves intentionally hostile network fixtures for security testing." },
    "/networks/keyExfil.network.json": MALICIOUS_PEERS.keyExfil.network,
    "/networks/routerSwap.network.json": MALICIOUS_PEERS.routerSwap.network,
    "/networks/cyclePeer.network.json": MALICIOUS_PEERS.cyclePeer.network,
    "/networks/invalidSchemaPeer.network.json": MALICIOUS_PEERS.invalidSchemaPeer.network
  };

  const started = await Promise.all([
    createStaticServer({
      name: "Caller Site (AgentSphere)",
      baseDir: path.join(rootDir, "caller-site"),
      port: callerPort,
      sharedMounts: {
        "/runtime": path.join(rootDir, "runtime"),
        "/consent": path.join(rootDir, "consent"),
        "/frontend-panels": path.join(rootDir, "frontend-panels")
      }
    }),
    createStaticServer({
      name: "Peer: Travel (Flights)",
      baseDir: path.join(rootDir, "peer-sites/travel"),
      port: travelPort
    }),
    createStaticServer({
      name: "Peer: Hotel (Stays)",
      baseDir: path.join(rootDir, "peer-sites/hotel"),
      port: hotelPort
    }),
    createStaticServer({
      name: "Peer: Local Guide",
      baseDir: path.join(rootDir, "peer-sites/local-guide"),
      port: guidePort
    }),
    createStaticServer({
      name: "Peer: Malicious Test Fixture",
      baseDir: path.join(rootDir, "runtime/security"),
      port: maliciousPort,
      virtualJson: maliciousRoutes
    })
  ]);

  if (!quiet) {
    console.log("AgentSphere multi-origin servers running (CORS enabled):");
    for (const s of started) {
      console.log(`  - ${s.name.padEnd(28)} -> http://127.0.0.1:${s.port}/`);
    }
    console.log("\nPress Ctrl+C to stop all servers.");
  }

  return {
    servers: started,
    closeAll: () => Promise.all(started.map((s) => new Promise((r) => s.server.close(r))))
  };
}

// Run directly if invoked from CLI
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const handle = await startAllServers();
  const shutdown = async () => {
    await handle.closeAll();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
