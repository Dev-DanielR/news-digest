#!/usr/bin/env node
import { textMessageBody } from "@news-digest/shared";
import { openDb, type DbHandle } from "./db/index.js";
import { applyMigrations } from "./db/migrate.js";
import * as contributorsSvc from "./services/contributors.js";
import * as tagsSvc from "./services/tags.js";
import * as storiesSvc from "./services/stories.js";
import * as notesSvc from "./services/notes.js";
import { logger } from "./logger.js";

function usage(): never {
  console.log(`Usage:
  central serve
  central migrate
  central contributors create --name <n> [--kind human|llm] [--oidc-sub <s>] [--admin]
  central contributors key --id <contributorId>
  central contributors disable --id <id> [--enable]
  central tags create --slug <s> --label <l> [--description <d>]
  central stories create --title <t> [--summary <s>]
  central notes create --contributor-id <id> --title <t> --tag <slug> [--tag ...] [--body-text <text>] [--story-id <id>]
`);
  process.exit(1);
}

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i >= 0 && args[i + 1] && !args[i + 1]!.startsWith("--")) return args[i + 1];
  return undefined;
}

function flags(args: string[], name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === name && args[i + 1] && !args[i + 1]!.startsWith("--")) {
      out.push(args[i + 1]!);
      i++;
    }
  }
  return out;
}

function has(args: string[], name: string): boolean {
  return args.includes(name);
}

async function withDb<T>(fn: (h: DbHandle) => Promise<T>): Promise<T> {
  const h = await openDb();
  try {
    return await fn(h);
  } finally {
    await h.close();
  }
}

async function cmdServe() {
  await import("./main.js");
}

async function cmdMigrate() {
  await withDb(async (h) => {
    await applyMigrations(h.db);
    console.log("Migrations applied (" + h.kind + ")");
  });
}

async function cmdContributors(args: string[]) {
  const sub = args[0];
  const rest = args.slice(1);
  if (sub === "create") {
    const name = flag(rest, "--name");
    if (!name) usage();
    const kind = (flag(rest, "--kind") as "human" | "llm" | undefined) ?? "human";
    const oidc = flag(rest, "--oidc-sub");
    const isAdmin = has(rest, "--admin");
    await withDb(async (h) => {
      const c = await contributorsSvc.createContributor(h.db, {
        display_name: name!,
        kind,
        oidc_sub: oidc,
        is_admin: isAdmin,
      });
      console.log(JSON.stringify(c));
    });
    return;
  }
  if (sub === "key") {
    const id = flag(rest, "--id");
    if (!id) usage();
    await withDb(async (h) => {
      const k = await contributorsSvc.issueApiKey(h.db, id!);
      console.log(JSON.stringify(k));
    });
    return;
  }
  if (sub === "disable") {
    const id = flag(rest, "--id");
    if (!id) usage();
    const disabled = !has(rest, "--enable");
    await withDb(async (h) => {
      const c = await contributorsSvc.setDisabled(h.db, id!, disabled);
      console.log(JSON.stringify(c));
    });
    return;
  }
  usage();
}

async function cmdTags(args: string[]) {
  if (args[0] !== "create") usage();
  const rest = args.slice(1);
  const slug = flag(rest, "--slug");
  const label = flag(rest, "--label");
  if (!slug || !label) usage();
  await withDb(async (h) => {
    const tag = await tagsSvc.createTag(h.db, {
      slug: slug!,
      label: label!,
      description: flag(rest, "--description"),
    });
    console.log(JSON.stringify(tag));
  });
}

async function cmdStories(args: string[]) {
  if (args[0] !== "create") usage();
  const rest = args.slice(1);
  const title = flag(rest, "--title");
  if (!title) usage();
  await withDb(async (h) => {
    const story = await storiesSvc.createStory(h.db, {
      title: title!,
      summary: flag(rest, "--summary"),
    });
    console.log(JSON.stringify(story));
  });
}

async function cmdNotes(args: string[]) {
  if (args[0] !== "create") usage();
  const rest = args.slice(1);
  const contributorId = flag(rest, "--contributor-id");
  const title = flag(rest, "--title");
  const tagList = flags(rest, "--tag");
  const bodyText = flag(rest, "--body-text") ?? "";
  const storyId = flag(rest, "--story-id");
  if (!contributorId || !title || tagList.length === 0) usage();
  await withDb(async (h) => {
    const note = await notesSvc.createNote(h.db, contributorId!, {
      title: title!,
      body: textMessageBody(bodyText || title!),
      tags: tagList,
      story_ids: storyId ? [storyId] : [],
    });
    console.log(JSON.stringify(note));
  });
}

async function main() {
  let argv = process.argv.slice(2);
  // pnpm run / exec sometimes forwards a literal "--"
  if (argv[0] === "--") argv = argv.slice(1);
  const cmd = argv[0];
  if (!cmd) usage();
  try {
    if (cmd === "serve") await cmdServe();
    else if (cmd === "migrate") await cmdMigrate();
    else if (cmd === "contributors") await cmdContributors(argv.slice(1));
    else if (cmd === "tags") await cmdTags(argv.slice(1));
    else if (cmd === "stories") await cmdStories(argv.slice(1));
    else if (cmd === "notes") await cmdNotes(argv.slice(1));
    else usage();
  } catch (err) {
    logger.error({ err }, "cli failed");
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();
