import { createServer } from "node:http";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));
const maxBodySize = 10_000;
const rateLimitWindowMs = 10 * 60 * 1000;
const rateLimitMax = 5;
const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/script.js", ["script.js", "text/javascript; charset=utf-8"]],
]);

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodySize) {
      throw new Error("Request body is too large.");
    }
    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function validateContact(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return "Please provide your contact details and message.";
  }

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  const message = typeof payload.message === "string" ? payload.message.trim() : "";

  if (!name || name.length > 80) {
    return "Please enter your name (up to 80 characters).";
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Please enter a valid email address.";
  }
  if (message.length < 10 || message.length > 5000) {
    return "Please write a message between 10 and 5,000 characters.";
  }

  return { name, email, message };
}

export function createAppServer({
  dataFile = path.join(projectDir, "data", "messages.jsonl"),
} = {}) {
  const submissionsByIp = new Map();

  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    const requestUrl = new URL(request.url, "http://localhost");

    if (requestUrl.pathname === "/api/contact") {
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        return sendJson(response, 405, { error: "Method not allowed." });
      }

      if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] || "")) {
        return sendJson(response, 415, { error: "Please submit the form as JSON." });
      }

      const now = Date.now();
      const ip = request.socket.remoteAddress || "unknown";
      const recentSubmissions = (submissionsByIp.get(ip) || []).filter(
        (timestamp) => now - timestamp < rateLimitWindowMs,
      );
      if (recentSubmissions.length >= rateLimitMax) {
        return sendJson(response, 429, { error: "Too many messages. Please try again later." });
      }
      recentSubmissions.push(now);
      submissionsByIp.set(ip, recentSubmissions);

      let payload;
      try {
        payload = await readJsonBody(request);
      } catch (error) {
        const status = error instanceof SyntaxError ? 400 : 413;
        const message = status === 400 ? "Please submit valid JSON." : error.message;
        return sendJson(response, status, { error: message });
      }

      const contact = validateContact(payload);
      if (typeof contact === "string") {
        return sendJson(response, 400, { error: contact });
      }

      try {
        await mkdir(path.dirname(dataFile), { recursive: true });
        await appendFile(
          dataFile,
          `${JSON.stringify({ ...contact, receivedAt: new Date().toISOString() })}\n`,
          { encoding: "utf8", mode: 0o600 },
        );
      } catch (error) {
        console.error("Could not save contact message:", error);
        return sendJson(response, 500, { error: "Your message could not be saved. Please try again." });
      }

      return sendJson(response, 201, { message: "Message received." });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      return sendJson(response, 405, { error: "Method not allowed." });
    }

    const publicFile = publicFiles.get(requestUrl.pathname);
    if (!publicFile) {
      return sendJson(response, 404, { error: "Not found." });
    }

    try {
      const content = await readFile(path.join(projectDir, publicFile[0]));
      response.writeHead(200, { "Content-Type": publicFile[1] });
      response.end(request.method === "HEAD" ? undefined : content);
    } catch (error) {
      console.error("Could not serve portfolio file:", error);
      sendJson(response, 500, { error: "Unable to load the page." });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`Portfolio server listening on http://localhost:${port}`);
  });
}
