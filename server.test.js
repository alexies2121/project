import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { createAppServer } from "./server.js";

const servers = [];
const tempDirs = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
  await Promise.all(tempDirs.splice(0).map((directory) => rm(directory, { recursive: true })));
});

async function startTestServer() {
  const directory = await mkdtemp(path.join(tmpdir(), "portfolio-contact-"));
  tempDirs.push(directory);
  const dataFile = path.join(directory, "messages.jsonl");
  const server = createAppServer({ dataFile });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return { url: `http://127.0.0.1:${address.port}`, dataFile };
}

test("contact endpoint validates and persists a message", async () => {
  const { url, dataFile } = await startTestServer();
  const invalid = await fetch(`${url}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Alex", email: "not-an-email", message: "A useful message" }),
  });
  assert.equal(invalid.status, 400);

  const response = await fetch(`${url}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "  Alex  ",
      email: "alex@example.com",
      message: "  I would like to discuss a project.  ",
    }),
  });
  assert.equal(response.status, 201);

  const [storedMessage] = (await readFile(dataFile, "utf8")).trim().split("\n").map(JSON.parse);
  assert.deepEqual(
    { name: storedMessage.name, email: storedMessage.email, message: storedMessage.message },
    {
      name: "Alex",
      email: "alex@example.com",
      message: "I would like to discuss a project.",
    },
  );
  assert.ok(storedMessage.receivedAt);
});

test("contact endpoint rejects non-JSON and oversized payloads", async () => {
  const { url } = await startTestServer();
  const nonJson = await fetch(`${url}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "message",
  });
  assert.equal(nonJson.status, 415);

  const oversized = await fetch(`${url}/api/contact`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "A".repeat(12_000) }),
  });
  assert.equal(oversized.status, 413);
});
