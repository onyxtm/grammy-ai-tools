import type { Context } from "grammy";
import type { MultimodalHandlers } from "./types";

export interface MultimodalExtraction {
  text?: string;
  voiceText?: string;
  imageText?: string;
  combined?: string;
}

export async function extractMultimodalInput<C extends Context>(
  ctx: C,
  handlers: MultimodalHandlers<C> = {}
): Promise<MultimodalExtraction> {
  const message = ctx.message as
    | {
        text?: string;
        caption?: string;
        voice?: { file_id: string };
        photo?: Array<{ file_id: string }>;
      }
    | undefined;

  if (!message) {
    return {};
  }

  const text = message.text ?? message.caption;

  let voiceText: string | undefined;
  if (message.voice?.file_id && handlers.transcribeVoice) {
    voiceText = await handlers.transcribeVoice(message.voice.file_id, ctx);
  }

  let imageText: string | undefined;
  if (message.photo && message.photo.length > 0 && handlers.describeImage) {
    const best = message.photo[message.photo.length - 1]?.file_id;
    if (best) {
      imageText = await handlers.describeImage(best, ctx);
    }
  }

  const combined = [text, voiceText, imageText]
    .filter((value): value is string => Boolean(value && value.trim().length > 0))
    .join("\n\n");

  return {
    text,
    voiceText,
    imageText,
    combined: combined || undefined
  };
}