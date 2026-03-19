import { describe, expect, test, vi } from "vitest";
import { createMemoryAdapter, InMemoryMemoryAdapter } from "../src/memory";
import { extractMultimodalInput } from "../src/multimodal";
import { createTelegramStreamer } from "../src/streaming";

describe("memory adapter", () => {
  test("supports set/get/append/clear operations", async () => {
    const adapter = new InMemoryMemoryAdapter();

    await adapter.setSession({
      sessionId: "s1",
      messages: [{ role: "user", content: "hello", timestamp: 1 }]
    });

    await adapter.appendMessage("s1", {
      role: "assistant",
      content: "hi",
      timestamp: 2
    });

    const session = await adapter.getSession("s1");
    expect(session.messages).toHaveLength(2);
    expect(session.messages[1]?.content).toBe("hi");

    await adapter.clearSession("s1");
    const cleared = await adapter.getSession("s1");
    expect(cleared.messages).toHaveLength(0);

    await expect(adapter.healthCheck()).resolves.toEqual({
      ok: true,
      details: "in-memory"
    });
  });

  test("returns in-memory default when no adapter is provided", () => {
    const adapter = createMemoryAdapter();
    expect(adapter).toBeInstanceOf(InMemoryMemoryAdapter);
  });

  test("returns provided adapter when supplied", () => {
    const provided = new InMemoryMemoryAdapter();
    const resolved = createMemoryAdapter(provided);
    expect(resolved).toBe(provided);
  });
});

describe("multimodal extraction", () => {
  test("returns empty payload without message", async () => {
    const result = await extractMultimodalInput({} as never);
    expect(result).toEqual({});
  });

  test("extracts text, voice and image with handlers", async () => {
    const transcribeVoice = vi.fn(async () => "voice text");
    const describeImage = vi.fn(async () => "image text");

    const result = await extractMultimodalInput(
      {
        message: {
          caption: "hello",
          voice: { file_id: "voice-1" },
          photo: [{ file_id: "img-1" }, { file_id: "img-best" }]
        }
      } as never,
      {
        transcribeVoice,
        describeImage
      }
    );

    expect(result.text).toBe("hello");
    expect(result.voiceText).toBe("voice text");
    expect(result.imageText).toBe("image text");
    expect(result.combined).toContain("hello");
    expect(result.combined).toContain("voice text");
    expect(result.combined).toContain("image text");
    expect(transcribeVoice).toHaveBeenCalledWith("voice-1", expect.anything());
    expect(describeImage).toHaveBeenCalledWith("img-best", expect.anything());
  });

  test("drops empty combined string", async () => {
    const result = await extractMultimodalInput(
      {
        message: {
          text: "   "
        }
      } as never
    );

    expect(result.combined).toBeUndefined();
  });
});

describe("telegram streaming helper", () => {
  test("pushes and finalizes streamed text", async () => {
    const editMessageText = vi.fn(async () => ({}));
    const reply = vi.fn(async () => ({
      chat: { id: 10 },
      message_id: 20
    }));

    const ctx = {
      reply,
      api: { editMessageText }
    };

    const streamer = await createTelegramStreamer(ctx as never, {
      initialText: "starting",
      updateIntervalMs: 0
    });

    await streamer.push("hel");
    await streamer.push("lo");
    await streamer.finalize();

    expect(reply).toHaveBeenCalledWith("starting", { parse_mode: undefined });
    expect(editMessageText).toHaveBeenLastCalledWith(10, 20, "hello", {
      parse_mode: undefined
    });
  });

  test("finalize overrides buffer when final text is provided", async () => {
    const editMessageText = vi.fn(async () => ({}));
    const ctx = {
      reply: vi.fn(async () => ({ chat: { id: 1 }, message_id: 2 })),
      api: { editMessageText }
    };

    const streamer = await createTelegramStreamer(ctx as never, {
      updateIntervalMs: 0
    });

    await streamer.push("partial");
    await streamer.finalize("final-text");

    expect(editMessageText).toHaveBeenLastCalledWith(1, 2, "final-text", {
      parse_mode: undefined
    });
  });
});
