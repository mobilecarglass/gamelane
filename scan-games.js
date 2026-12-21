#!/usr/bin/env node
/**
 * GameLane scanner
 * Scans /games for *.html, reads the top meta comment, writes games.json
 */

const fs = require("fs");
const path = require("path");

const GAMES_DIR = path.join(__dirname, "games");
const OUT = path.join(__dirname, "games.json");
const SITEMAP = path.join(__dirname, "sitemap.xml");
const INDEX = path.join(__dirname, "index.html");
const SITE = "https://gamelane.app";

function parseMeta(html) {
  // Allow optional BOM
  html = html.replace(/^\uFEFF/, "");
  const match = html.match(/<!--\s*([\s\S]*?)-->/);
  if (!match) return {};
  const meta = {};
  match[1].split("\n").forEach((line) => {
    const m = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.+?)\s*$/);
    if (m) {
      const key = m[1].toLowerCase();
      let val = m[2].trim();
      if (key === "tags") {
        val = val.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
      }
      meta[key] = val;
    }
  });
  return meta;
}

function titleFromId(id) {
  return id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

if (!fs.existsSync(GAMES_DIR)) {
  console.error("No games/ folder found");
  process.exit(1);
}

const files = fs
  .readdirSync(GAMES_DIR)
  .filter((f) => f.endsWith(".html") && !f.startsWith("."))
  .sort();

console.log(`Scanning ${files.length} file(s) in games/ ...`);

const games = files.map((file) => {
  const id = path.basename(file, ".html");
  const full = path.join(GAMES_DIR, file);
  const html = fs.readFileSync(full, "utf8");
  const meta = parseMeta(html);

  const game = {
    id,
    title: meta.title || titleFromId(id),
    description: meta.description || "",
    url: `games/${file}`,
    tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [],
    thumbnail: meta.thumbnail || null,
  };

  console.log(`  ✓ ${game.title} (${file})${game.thumbnail ? " [thumb]" : ""}`);
  return game;
});

fs.writeFileSync(OUT, JSON.stringify(games, null, 2) + "\n");
console.log(`\nWrote ${OUT} with ${games.length} game(s)`);

// ----- sitemap.xml (keeps existing lastmod values, adds new URLs) -----
function writeSitemap(list) {
  const today = new Date().toISOString().slice(0, 10);
  const existing = {};
  if (fs.existsSync(SITEMAP)) {
    const old = fs.readFileSync(SITEMAP, "utf8");
    const re = /<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>\s*<\/url>/g;
    let m;
    while ((m = re.exec(old))) existing[m[1].trim()] = m[2].trim();
  }
  const urls = [SITE + "/", ...list.map((g) => SITE + "/" + g.url)];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${existing[u] || today}</lastmod>\n  </url>`).join("\n") +
    '\n</urlset>\n';
  fs.writeFileSync(SITEMAP, xml);
  console.log(`Wrote ${SITEMAP} with ${urls.length} URL(s)`);
}

// ----- static game directory in index.html (crawler-friendly links) -----
function writeDirectory(list) {
  if (!fs.existsSync(INDEX)) return;
  const esc = (str) => String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const html = fs.readFileSync(INDEX, "utf8");
  const start = "<!-- GAME_DIRECTORY_START -->";
  const end = "<!-- GAME_DIRECTORY_END -->";
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a === -1 || b === -1 || b < a) return;
  const items = list.map((g) =>
    `      <li><a href="${esc(g.url)}">${esc(g.title)}</a> — ${esc(g.description)}</li>`
  ).join("\n");
  const out = html.slice(0, a + start.length) + "\n" + items + "\n" + html.slice(b);
  if (out !== html) {
    fs.writeFileSync(INDEX, out);
    console.log(`Updated game directory in ${INDEX}`);
  }
}

writeSitemap(games);
writeDirectory(games);
