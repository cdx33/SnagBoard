import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  parseFrontMatter,
  SEND_TEMPLATE_IDS,
  sendTemplateMetaSchema,
  type SendTemplate,
  type SendTemplateId,
  type SendTemplateInfo,
} from "@/lib/send/types";

/** Reads `prompts/send/*.md` (SPEC §9.1). Cached per server instance; `next.config.ts` traces the folder into the routes. */

const DIR = path.join(process.cwd(), "prompts", "send");
let cache: Promise<SendTemplate[]> | null = null;

export function parseTemplate(id: SendTemplateId, text: string): SendTemplate {
  const parsed = parseFrontMatter(text);
  if (!parsed) throw new Error(`prompts/send/${id}.md has no front matter.`);
  const meta = sendTemplateMetaSchema.safeParse(parsed.meta);
  if (!meta.success) throw new Error(`prompts/send/${id}.md: ${meta.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  if (!parsed.body) throw new Error(`prompts/send/${id}.md has no instructions.`);
  return { id, ...meta.data, body: parsed.body };
}

async function load(): Promise<SendTemplate[]> {
  return Promise.all(SEND_TEMPLATE_IDS.map(async (id) => parseTemplate(id, await readFile(path.join(DIR, `${id}.md`), "utf8"))));
}

export async function listSendTemplates(): Promise<SendTemplate[]> {
  cache ??= load().catch((err: unknown) => {
    cache = null;
    throw err;
  });
  return cache;
}

export async function getSendTemplate(id: SendTemplateId): Promise<SendTemplate> {
  const t = (await listSendTemplates()).find((x) => x.id === id);
  if (!t) throw new Error(`Unknown send template ${id}.`);
  return t;
}

export function templateInfo({ body, ...info }: SendTemplate): SendTemplateInfo {
  void body;
  return info;
}
