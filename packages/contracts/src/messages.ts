// Error dictionary and localization keys. A response carries a key, never a sentence. The interface picks the text.
// English and Simplified Chinese are the two languages of the first release. Each thread keeps its texts in its folder.
import { coreEn, coreZhCN } from "./core/messages.ts";
import { knowledgeEn, knowledgeZhCN } from "./knowledge/messages.ts";
import { phoneEn, phoneZhCN } from "./phone/messages.ts";

const en = { ...coreEn, ...knowledgeEn, ...phoneEn } as const;
export type MessageKey = keyof typeof en;
// Sorted, so that the published list does not depend on the folder of a text.
export const messageKeys = Object.keys(en).sort() as MessageKey[];
const zhCN: Record<MessageKey, string> = { ...coreZhCN, ...knowledgeZhCN, ...phoneZhCN };

export const MESSAGES: Record<"en" | "zh-CN", Record<MessageKey, string>> = { en, "zh-CN": zhCN };
