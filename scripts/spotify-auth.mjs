import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

const AUTHORIZATION_URL = "https://accounts.spotify.com/authorize";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const REQUIRED_SCOPES = [
  "user-read-currently-playing",
  "user-read-recently-played",
  "user-top-read",
];
const CALLBACK_PATH = "/callback";
const TIMEOUT_MS = 10 * 60 * 1000;

function requiredEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function validateRedirectUri(value) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "8888" ||
    url.pathname !== CALLBACK_PATH ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "SPOTIFY_REDIRECT_URI must be http://127.0.0.1:8888/callback"
    );
  }
  return url;
}

async function exchangeCode({ clientId, clientSecret, redirectUri, code }) {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString(
    "base64"
  );
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!response.ok) {
    throw new Error(`Spotify token exchange failed (${response.status})`);
  }

  const payload = await response.json();
  if (typeof payload.refresh_token !== "string" || !payload.refresh_token) {
    throw new Error("Spotify did not return a refresh token");
  }

  return payload.refresh_token;
}

const clientId = requiredEnvironment("SPOTIFY_CLIENT_ID");
const clientSecret = requiredEnvironment("SPOTIFY_CLIENT_SECRET");
const redirectUri = validateRedirectUri(
  process.env.SPOTIFY_REDIRECT_URI ?? "http://127.0.0.1:8888/callback"
);
const state = randomBytes(32).toString("hex");
const authorizationUrl = new URL(AUTHORIZATION_URL);
authorizationUrl.search = new URLSearchParams({
  client_id: clientId,
  response_type: "code",
  redirect_uri: redirectUri.href,
  state,
  scope: REQUIRED_SCOPES.join(" "),
}).toString();

let finished = false;
let timeout;

function finish(server, code = 0) {
  if (finished) return;
  finished = true;
  clearTimeout(timeout);
  server.close(() => {
    process.exitCode = code;
  });
}

const server = createServer(async (request, response) => {
  if (finished) return;

  let requestUrl;
  try {
    requestUrl = new URL(request.url ?? CALLBACK_PATH, redirectUri);
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Invalid callback URL");
    return;
  }

  if (requestUrl.pathname !== CALLBACK_PATH) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  if (requestUrl.searchParams.get("state") !== state) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Invalid OAuth state");
    finish(server, 1);
    return;
  }

  const error = requestUrl.searchParams.get("error");
  if (error) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Spotify authorization was not completed");
    console.error(`Spotify authorization failed: ${error}`);
    finish(server, 1);
    return;
  }

  const codeValue = requestUrl.searchParams.get("code");
  if (!codeValue) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Authorization code is missing");
    finish(server, 1);
    return;
  }

  try {
    const refreshToken = await exchangeCode({
      clientId,
      clientSecret,
      redirectUri: redirectUri.href,
      code: codeValue,
    });

    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(
      "<h1>Spotify authorization complete</h1><p>You can close this window and return to the terminal.</p>"
    );
    console.log("\nAdd this value to .dev.vars and Cloudflare Pages Secrets:");
    console.log(`SPOTIFY_REFRESH_TOKEN=${refreshToken}`);
    finish(server, 0);
  } catch (error) {
    response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Spotify token exchange failed");
    console.error(error instanceof Error ? error.message : "Unknown error");
    finish(server, 1);
  }
});

server.on("error", (error) => {
  console.error(error.message);
  finish(server, 1);
});

server.listen(Number(redirectUri.port), "127.0.0.1", () => {
  console.log("Open this URL in a browser to authorize the site owner:");
  console.log(authorizationUrl.href);
  console.log(
    "\nWaiting for Spotify callback on http://127.0.0.1:8888/callback …"
  );
});

timeout = setTimeout(() => {
  console.error("Spotify authorization timed out after 10 minutes");
  finish(server, 1);
}, TIMEOUT_MS);
timeout.unref();
