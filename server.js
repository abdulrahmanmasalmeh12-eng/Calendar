import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const scrypt = promisify(scryptCallback);
const DATA_DIR = path.resolve(process.env.CLASSDAY_DATA_DIR || "data");
const DATA_FILE = path.join(DATA_DIR, "store.json");
const WEB_ROOT = path.resolve("dist");
const SESSION_COOKIE = "classday_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const ALLOWED_SOURCES = new Set(["Google Classroom", "Canvas", "Personal"]);
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};
const authAttempts = new Map();
const pendingSignups = new Set();

function emptyStore() {
  return { users: {}, sessions: {} };
}

async function readStore() {
  try {
    const parsed = JSON.parse(await readFile(DATA_FILE, "utf8"));
    if (!parsed || !parsed.users || Array.isArray(parsed.users) || typeof parsed.users !== "object" ||
      !parsed.sessions || Array.isArray(parsed.sessions) || typeof parsed.sessions !== "object") {
      throw new Error("The account store has an invalid format.");
    }
    return parsed;
  } catch (error) {
    if (error.code === "ENOENT") return emptyStore();
    throw error;
  }
}

let store;
let storeLoadError = null;
const storeReady = readStore().then((loaded) => {
  store = loaded;
}).catch((error) => {
  storeLoadError = error;
  console.error("Could not load Classday account storage.", error);
});
let saveQueue = Promise.resolve();

async function saveStore() {
  const operation = saveQueue.catch(() => {}).then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const temporaryFile = `${DATA_FILE}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporaryFile, JSON.stringify(store), { mode: 0o600 });
    await rename(temporaryFile, DATA_FILE);
  });
  saveQueue = operation;
  await operation;
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const declaredLength = Number(request.headers["content-length"] || 0);
  if (declaredLength > MAX_BODY_BYTES) throw Object.assign(new Error("Request is too large."), { status: 413 });

  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw Object.assign(new Error("Request is too large."), { status: 413 });
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Expected an object.");
    return body;
  } catch {
    throw Object.assign(new Error("Invalid request body."), { status: 400 });
  }
}

function getCookie(request, name) {
  for (const cookie of (request.headers.cookie || "").split(";")) {
    const separator = cookie.indexOf("=");
    if (separator >= 0 && cookie.slice(0, separator).trim() === name) return cookie.slice(separator + 1).trim();
  }
  return "";
}

function tokenDigest(token) {
  return createHash("sha256").update(token).digest("hex");
}

function getUser(request) {
  const token = getCookie(request, SESSION_COOKIE);
  const sessionKey = token ? tokenDigest(token) : "";
  const session = store.sessions[sessionKey];
  if (!session || session.expiresAt <= Date.now()) {
    if (session) delete store.sessions[sessionKey];
    return null;
  }
  return store.users[session.userId] || null;
}

async function setSession(response, user, request) {
  const token = randomBytes(32).toString("hex");
  store.sessions[tokenDigest(token)] = { userId: user.id, expiresAt: Date.now() + SESSION_TTL_SECONDS * 1000 };
  await saveStore();
  const secure = process.env.NODE_ENV === "production" || request.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  response.setHeader("Set-Cookie", `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}${secure}`);
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

function requestIp(request) {
  const forwardedFor = request.headers["x-forwarded-for"];
  if (typeof forwardedFor === "string") {
    const addresses = forwardedFor.split(",").map((address) => address.trim()).filter(Boolean);
    if (addresses.length) return addresses[addresses.length - 1];
  }
  return request.socket.remoteAddress || "unknown";
}

function checkAuthRateLimit(request) {
  const now = Date.now();
  const key = requestIp(request);
  const attempts = (authAttempts.get(key) || []).filter((timestamp) => now - timestamp < 15 * 60 * 1000);
  if (attempts.length >= 10) return false;
  attempts.push(now);
  authAttempts.set(key, attempts);
  return true;
}

function validEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function hashPassword(password, salt) {
  return scrypt(password, salt, 64);
}

async function readAssignments(request, response) {
  const user = getUser(request);
  if (!user) {
    send(response, 401, { error: "Please sign in again." });
    return null;
  }
  return user;
}

function validateAssignments(value) {
  if (!Array.isArray(value) || value.length > 5000) return null;
  const clean = [];
  const ids = new Set();
  for (const event of value) {
    if (!event || typeof event !== "object" || Array.isArray(event)) return null;
    if (typeof event.id !== "string" || !event.id || event.id.length > 240 || ids.has(event.id)) return null;
    ids.add(event.id);
    if (!ALLOWED_SOURCES.has(event.source)) return null;
    if (typeof event.title !== "string" || !event.title.trim() || event.title.length > 500) return null;
    if (typeof event.course !== "string" || event.course.length > 300) return null;
    if (typeof event.dueDate !== "string" || event.dueDate.length > 40 || Number.isNaN(Date.parse(event.dueDate))) return null;
    clean.push({
      id: event.id,
      source: event.source,
      title: event.title,
      course: event.course,
      dueDate: event.dueDate
    });
  }
  return clean;
}

async function handleApi(request, response, url) {
  await storeReady;
  if (storeLoadError) throw new Error("Classday account storage could not be loaded.");
  const route = `${request.method} ${url.pathname}`;

  if (route === "GET /api/health") {
    send(response, 200, { ok: true });
    return;
  }
  if (route === "GET /api/session") {
    const user = getUser(request);
    send(response, 200, { user: user ? publicUser(user) : null });
    return;
  }
  if (route === "POST /api/auth/signup" || route === "POST /api/auth/login") {
    if (!checkAuthRateLimit(request)) {
      send(response, 429, { error: "Too many sign-in attempts. Please wait a few minutes and try again." });
      return;
    }
    const body = await readJsonBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!validEmail(email) || password.length < 8 || password.length > 128) {
      send(response, 400, { error: "Enter a valid email and a password between 8 and 128 characters." });
      return;
    }

    let user = Object.values(store.users).find((candidate) => candidate.email === email);
    if (route.endsWith("/signup")) {
      if (user || pendingSignups.has(email)) {
        send(response, 409, { error: "An account with that email already exists." });
        return;
      }
      pendingSignups.add(email);
      try {
        const salt = randomBytes(16).toString("hex");
        const passwordHash = await hashPassword(password, salt);
        user = {
          id: randomUUID(),
          email,
          name: email.split("@")[0].slice(0, 60),
          salt,
          passwordHash: passwordHash.toString("hex"),
          events: []
        };
        store.users[user.id] = user;
      } finally {
        pendingSignups.delete(email);
      }
    } else {
      const suppliedHash = user
        ? await hashPassword(password, user.salt)
        : await hashPassword(password, "classday-unknown-account-salt");
      const storedHash = Buffer.from(user?.passwordHash || "", "hex");
      if (!user || storedHash.length !== suppliedHash.length || !timingSafeEqual(storedHash, suppliedHash)) {
        send(response, 401, { error: "Email or password is incorrect." });
        return;
      }
    }

    await setSession(response, user, request);
    send(response, 200, { user: publicUser(user) });
    return;
  }
  if (route === "POST /api/auth/logout") {
    const token = getCookie(request, SESSION_COOKIE);
    if (token) delete store.sessions[tokenDigest(token)];
    await saveStore();
    send(response, 200, { ok: true }, {
      "Set-Cookie": `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
    });
    return;
  }

  const user = await readAssignments(request, response);
  if (!user) return;
  if (route === "GET /api/assignments") {
    send(response, 200, { events: user.events || [] });
    return;
  }
  if (route === "PUT /api/assignments") {
    const body = await readJsonBody(request);
    const incoming = validateAssignments(body.events);
    if (!incoming) {
      send(response, 400, { error: "The assignment list is invalid." });
      return;
    }
    const replaceSource = body.replaceSource || "";
    if (replaceSource && !ALLOWED_SOURCES.has(replaceSource)) {
      send(response, 400, { error: "The assignment source is invalid." });
      return;
    }
    if (replaceSource && incoming.some((event) => event.source !== replaceSource)) {
      send(response, 400, { error: "A source sync can only replace assignments from that source." });
      return;
    }

    const existing = user.events || [];
    if (replaceSource) {
      user.events = [...existing.filter((event) => event.source !== replaceSource), ...incoming];
    } else {
      const byId = new Map(existing.map((event) => [event.id, event]));
      for (const event of incoming) byId.set(event.id, event);
      user.events = [...byId.values()];
    }
    if (user.events.length > 5000) {
      user.events = existing;
      send(response, 400, { error: "Your calendar can contain up to 5,000 assignments." });
      return;
    }
    await saveStore();
    send(response, 200, { events: user.events });
    return;
  }
  send(response, 404, { error: "Not found." });
}

export function createApiHandler() {
  return (request, response, next = () => {}) => {
    let url;
    try {
      url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    } catch {
      send(response, 400, { error: "Invalid request URL." });
      return;
    }
    if (!url.pathname.startsWith("/api/")) {
      next();
      return;
    }

    if (!["GET", "POST", "PUT"].includes(request.method)) {
      send(response, 405, { error: "Method not allowed." }, { Allow: "GET, POST, PUT" });
      return;
    }
    if (["POST", "PUT"].includes(request.method) && request.headers.origin) {
      const requestHost = request.headers.host;
      try {
        if (new URL(request.headers.origin).host !== requestHost) {
          send(response, 403, { error: "Cross-origin requests are not allowed." });
          return;
        }
      } catch {
        send(response, 403, { error: "Invalid request origin." });
        return;
      }
    }

    void handleApi(request, response, url).catch((error) => {
      console.error("API request failed.", error);
      if (!response.headersSent) send(response, error.status || 500, { error: error.status ? error.message : "Something went wrong." });
    });
  };
}

const apiHandler = createApiHandler();

const server = createServer((request, response) => {
  apiHandler(request, response, () => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    } catch {
      response.writeHead(400);
      response.end("Bad request");
      return;
    }

    let filename = path.resolve(WEB_ROOT, `.${pathname}`);
    if (filename !== WEB_ROOT && !filename.startsWith(`${WEB_ROOT}${path.sep}`)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }

    stat(filename).then((info) => {
      if (info.isDirectory()) filename = path.join(filename, "index.html");
    }).catch((error) => {
      if (error.code !== "ENOENT") throw error;
      if (path.extname(pathname)) throw error;
      filename = path.join(WEB_ROOT, "index.html");
    }).then(() => readFile(filename)).then((contents) => {
      response.writeHead(200, {
        "Content-Type": MIME_TYPES[path.extname(filename)] || "application/octet-stream",
        "Cache-Control": filename.includes(`${path.sep}assets${path.sep}`)
          ? "public, max-age=31536000, immutable"
          : "no-cache",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(request.method === "HEAD" ? undefined : contents);
    }).catch((error) => {
      if (error.code === "ENOENT") {
        response.writeHead(404);
        response.end("Not found");
      } else {
        console.error("Could not serve a requested file.", error);
        response.writeHead(500);
        response.end("Internal server error");
      }
    });
  });
});

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT) || 10000;
  server.listen(port, "0.0.0.0", () => {
    console.log(`Classday listening on port ${port}.`);
  });
}
