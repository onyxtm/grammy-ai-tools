import type { Context } from "grammy";

export interface TelegramStreamOptions {
  initialText?: string;
  updateIntervalMs?: number;
  parseMode?: "Markdown" | "MarkdownV2" | "HTML";
}

export interface TelegramStreamer {
  push(chunk: string): Promise<void>;
  finalize(finalText?: string): Promise<void>;
}

export async function createTelegramStreamer<C extends Context>(
  ctx: C,
  options: TelegramStreamOptions = {}
): Promise<TelegramStreamer> {
  const initialText = options.initialText ?? "...";
  const updateIntervalMs = options.updateIntervalMs ?? 700;

  const sent = await ctx.reply(initialText, {
    parse_mode: options.parseMode
  });

  let buffer = "";
  let lastUpdate = 0;

  const update = async (force = false): Promise<void> => {
    const now = Date.now();
    if (!force && now - lastUpdate < updateIntervalMs) {
      return;
    }

    lastUpdate = now;
    await ctx.api.editMessageText(sent.chat.id, sent.message_id, buffer || initialText, {
      parse_mode: options.parseMode
    });
  };

  return {
    async push(chunk: string): Promise<void> {
      buffer += chunk;
      await update();
    },
    async finalize(finalText?: string): Promise<void> {
      if (finalText) {
        buffer = finalText;
      }
      await update(true);
    }
  };
}