"use client";

import { isModeId } from "./modes";
import type { ChatAttachment, ChatMessage, Conversation } from "./types";

export const CONVERSATIONS_KEY = "cyberchef:conversations:v1";
const MAX_STORED_CONVERSATIONS = 30;
const MAX_STORED_TEXT = 4000;

function sanitizeAttachmentForStorage(attachment: ChatAttachment): ChatAttachment {
  if (attachment.kind === "image") {
    return {
      ...attachment,
      dataUrl: undefined,
      status: undefined,
      progress: undefined,
      error: undefined,
      notice: attachment.dataUrl ? "Image data is not saved in chat history. Re-attach the image to ask follow-up questions." : attachment.notice,
    };
  }
  const text = attachment.text ?? "";
  if (text.length > MAX_STORED_TEXT) {
    return {
      ...attachment,
      text: text.slice(0, MAX_STORED_TEXT),
      truncated: true,
      notice: "The saved copy of this file was shortened. Re-attach the file for full context.",
      status: undefined,
      progress: undefined,
      error: undefined,
    };
  }
  return { ...attachment, status: undefined, progress: undefined, error: undefined };
}

/**
 * Chat history lives in localStorage. Large payloads (image data URLs and long
 * extracted text) are removed or shortened so the 5 MB quota is not exceeded.
 */
export function sanitizeConversationsForStorage(conversations: Conversation[]): Conversation[] {
  return [...conversations]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_STORED_CONVERSATIONS)
    .map((conversation) => ({
      ...conversation,
      messages: conversation.messages.map((message) => ({
        ...message,
        attachments: message.attachments?.map(sanitizeAttachmentForStorage),
      })),
    }));
}

export function loadConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: Conversation[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const record = item as Partial<Conversation>;
      if (typeof record.id !== "string" || !Array.isArray(record.messages)) continue;
      const messages: ChatMessage[] = [];
      for (const rawMessage of record.messages) {
        if (!rawMessage || typeof rawMessage !== "object") continue;
        const message = rawMessage as Partial<ChatMessage>;
        if ((message.role !== "user" && message.role !== "assistant") || typeof message.content !== "string") continue;
        messages.push({
          id: typeof message.id === "string" ? message.id : `m-${out.length}-${messages.length}`,
          role: message.role,
          content: message.content,
          attachments: Array.isArray(message.attachments) ? (message.attachments as ChatAttachment[]) : undefined,
          createdAt: typeof message.createdAt === "string" ? message.createdAt : new Date().toISOString(),
          mode: isModeId(message.mode) ? message.mode : undefined,
          error: message.error === true ? true : undefined,
        });
      }
      out.push({
        id: record.id,
        title: typeof record.title === "string" && record.title.trim() ? record.title : "New chat",
        mode: isModeId(record.mode) ? record.mode : "general",
        messages,
        createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
        updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString(),
      });
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  if (typeof window === "undefined") return;
  const sanitized = sanitizeConversationsForStorage(conversations);
  try {
    window.localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(sanitized));
    return;
  } catch {
    // Quota exceeded: drop attachment payloads entirely and try once more.
  }
  try {
    const minimal = sanitized.map((conversation) => ({
      ...conversation,
      messages: conversation.messages.map((message) => ({
        ...message,
        attachments: message.attachments?.map((attachment) => ({ ...attachment, text: undefined, dataUrl: undefined })),
      })),
    }));
    window.localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(minimal));
  } catch {
    // Storage is unavailable or full. Chat still works in memory for this session.
  }
}
