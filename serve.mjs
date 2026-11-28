// Minimal static server for the portfolio (correct MIME types for .gltf/.bin/.woff2/.mp3).
// Run: node serve.mjs   then open http://127.0.0.1:4317
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const port = Number(process.env.PORT) || 4317;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".gltf": "model/gltf+json",
  ".glb": "model/gltf-binary",
  ".bin": "application/octet-stream",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav"
};

const STREAM_MEDIA = new Set([".mp3", ".m4a", ".ogg", ".wav"]);

function resolveFile(urlPath) {
  // normalise separators, strip leading slashes, resolve inside root
  const clean = urlPath.split("\\").join("/").replace(/^\/+/, "");
  const file = path.resolve(root, clean);
  if (!file.startsWith(root)) return null;
  return file;
}

http
  .createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent((req.url || "/").split("?")[0]);
    } catch {
      res.writeHead(400).end("bad request");
      return;
    }
    if (rel === "/" || rel === "") rel = "/index.html";

    const file = resolveFile(rel);
    if (!file) {
      res.writeHead(403).end("forbidden");
      return;
    }

    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || "application/octet-stream";

    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { "content-type": "text/plain" }).end("not found: " + rel);
        return;
      }

      const headers = { "content-type": type, "cache-control": "no-cache", "accept-ranges": "bytes" };

      // byte ranges matter for <audio>: seeking + some browsers refuse a plain 200
      const range = req.headers.range;
      if (range && STREAM_MEDIA.has(ext)) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (m) {
          let start = m[1] === "" ? 0 : Number(m[1]);
          let end = m[2] === "" ? stat.size - 1 : Number(m[2]);
          if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
            res.writeHead(416, { "content-range": "bytes */" + stat.size }).end();
            return;
          }
          end = Math.min(end, stat.size - 1);
          res.writeHead(206, {
            ...headers,
            "content-range": "bytes " + start + "-" + end + "/" + stat.size,
            "content-length": String(end - start + 1)
          });
          fs.createReadStream(file, { start, end }).pipe(res);
          return;
        }
      }

      res.writeHead(200, { ...headers, "content-length": String(stat.size) });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(file).pipe(res);
    });
  })
  .listen(port, "127.0.0.1", () => {
    console.log("serving " + root);
    console.log("url http://127.0.0.1:" + port);
    console.log("pid " + process.pid);
  });
