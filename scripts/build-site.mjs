#!/usr/bin/env node
/*
 * Assembles the static site into docs/, which is the GitHub Pages root.
 *
 * Pages serves docs/ as-is, so the committed output must be complete: no build
 * step runs on the host, and nothing outside docs/ is fetched at runtime. The
 * skill and its dictionary are copied out of .agents/skills/rage-translate at
 * build time so there is exactly one source of truth in the repo.
 *
 *   npm run build:site                 # regenerate docs/ from .agents/skills
 *   npm run build:site -- --out /tmp/x # build somewhere else (previews)
 *   npm run build:site -- --skill-dir <dir> --allow-empty
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateRawSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_DIR = join(root, "site");
const SKILL_REL = join(".agents", "skills", "rage-translate");

function parseArgs(argv) {
  const args = { out: join(root, "docs"), skillDir: join(root, SKILL_REL), allowEmpty: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") args.out = resolve(argv[++i]);
    else if (arg === "--skill-dir") args.skillDir = resolve(argv[++i]);
    else if (arg === "--allow-empty") args.allowEmpty = true;
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write("usage: build-site [--out dir] [--skill-dir dir] [--allow-empty]\n");
      process.exit(0);
    } else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP with deflate, so the download needs no host dependency. */
function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, "utf8");
    const deflated = deflateRawSync(data);
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0x5a21, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(deflated.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBuf.length, 26);
    header.writeUInt16LE(0, 28);
    chunks.push(header, nameBuf, deflated);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(0, 12);
    entry.writeUInt16LE(0x5a21, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(deflated.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBuf.length, 28);
    entry.writeUInt32LE(0, 42);
    entry.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([entry, nameBuf]));
    offset += header.length + nameBuf.length + deflated.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, directory, end]);
}

function readDictionary(path) {
  if (!existsSync(path)) return null;
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${relative(root, path)} is not valid JSON: ${error.message}`);
  }
  if (!Array.isArray(parsed)) throw new Error(`${relative(root, path)} must be a JSON array`);
  const entries = [];
  parsed.forEach((entry, i) => {
    if (!entry || typeof entry !== "object" || typeof entry.phrase !== "string" || typeof entry.meaning !== "string") {
      throw new Error(`${relative(root, path)}[${i}] needs string "phrase" and "meaning" fields`);
    }
    entries.push(entry);
  });
  return entries;
}

export function buildSite(options = {}) {
  const out = options.out ?? join(root, "docs");
  const skillDir = options.skillDir ?? join(root, SKILL_REL);
  const allowEmpty = options.allowEmpty ?? false;
  const notes = [];

  const skillPath = join(skillDir, "SKILL.md");
  const dictionaryPath = join(skillDir, "dictionary.json");
  const hasSkill = existsSync(skillPath);
  const dictionary = readDictionary(dictionaryPath);

  if (!hasSkill && !allowEmpty) {
    throw new Error(
      `missing ${relative(root, skillPath) || skillPath}: run this after the skill lands, or pass --skill-dir/--allow-empty for a preview`,
    );
  }
  if (!hasSkill) notes.push("SKILL.md not found; downloads left out of this build");
  if (!dictionary) notes.push("dictionary.json not found; dictionary will render its empty state");

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  for (const file of ["index.html", "styles.css", "app.js", "audio.js"]) {
    cpSync(join(SITE_DIR, file), join(out, file));
  }
  cpSync(join(SITE_DIR, "assets"), join(out, "assets"), { recursive: true });
  writeFileSync(join(out, ".nojekyll"), "");

  mkdirSync(join(out, "content"), { recursive: true });
  writeFileSync(join(out, "content", "dictionary.json"), `${JSON.stringify(dictionary ?? [], null, 2)}\n`);

  if (hasSkill) {
    const skill = readFileSync(skillPath, "utf8");
    const downloadDir = join(out, "downloads", "rage-translate");
    mkdirSync(downloadDir, { recursive: true });
    writeFileSync(join(downloadDir, "SKILL.md"), skill);
    writeFileSync(
      join(out, "downloads", "rage-translate.zip"),
      zip([
        ["rage-translate/SKILL.md", skill],
        ["rage-translate/dictionary.json", readFileSync(dictionaryPath, "utf8")],
      ]),
    );
  }

  return { out, notes, entries: dictionary?.length ?? 0, hasSkill };
}

/** Content hash of every file under a directory, path-relative and sorted. */
export function hashTree(dir) {
  const files = new Map();
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.set(relative(dir, full).split("\\").join("/"), createHash("sha256").update(readFileSync(full)).digest("hex"));
    }
  };
  if (existsSync(dir)) walk(dir);
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const result = buildSite(args);
  process.stdout.write(`site: ${relative(root, result.out) || result.out} (${result.entries} dictionary entries)\n`);
  for (const note of result.notes) process.stdout.write(`  note: ${note}\n`);
}
