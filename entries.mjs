// xAI Grok Imagine image generation and editing for OhMyGame v3.
// Text-to-image uses POST /v1/images/generations; reference edits (1..5 images) use POST /v1/images/edits.
// The engine injects the apiKey secret only on requests to api.x.ai; this module only writes the placeholder.

const API = "https://api.x.ai/v1/images/";
const KEY = { authorization: "Bearer {{secret:apiKey}}" };

const MODELS = ["grok-imagine-image-2.0"];
const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"];
const RESOLUTIONS = ["1K", "2K"];
const QUALITIES = ["low", "medium", "auto"];

const EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

function mediaTypeOf(bytes) {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return "image/png";
}

function errorDetail(text) {
  const fallback = String(text ?? "").trim().slice(0, 500);
  try {
    const parsed = JSON.parse(text);
    const detail = parsed?.error?.message ?? (typeof parsed?.error === "string" ? parsed.error : undefined) ?? parsed?.message;
    if (detail) return String(detail).slice(0, 500);
  } catch {
    // Non-JSON response body; fall back to raw text.
  }
  return fallback || "request failed";
}

export default [
  {
    name: "image",
    summary: "Generate or edit an image with xAI Grok Imagine",
    description:
      "Text-to-image generation and reference-based editing (up to 5 project images via --images) using xAI's official Grok Imagine API. Your xAI API account pays per image; see docs.x.ai for pricing.",
    risk: "paid",
    scope: "project",
    provides: "image",
    positional: ["prompt"],
    input: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          minLength: 1,
          maxLength: 32000,
          description: "What to generate, or how to edit the reference images",
        },
        model: {
          enum: MODELS,
          default: "grok-imagine-image-2.0",
          description: "xAI Grok Imagine model ID",
        },
        aspectRatio: {
          enum: RATIOS,
          description: "Width-to-height ratio (1:1 to 21:9)",
        },
        resolution: {
          enum: RESOLUTIONS,
          description: "Output resolution (1K or 2K)",
        },
        quality: {
          enum: QUALITIES,
          default: "medium",
          description: "Image quality: low is faster and cheaper, medium has finer detail, auto lets xAI choose",
        },
        images: {
          type: "array",
          items: { type: "string", minLength: 1 },
          minItems: 1,
          maxItems: 5,
          description: "Up to 5 reference images in the project for editing",
        },
      },
      required: ["prompt"],
    },
    examples: [
      {
        input: {
          prompt: "A 16:9 cyberpunk city nightscape with neon reflections",
          aspectRatio: "16:9",
          resolution: "1K",
          quality: "medium",
        },
        about: "Generate a 16:9 image from text",
      },
      {
        input: {
          prompt: "Restyle into a watercolor illustration",
          aspectRatio: "3:2",
          resolution: "2K",
          images: ["reference.png"],
        },
        about: "Edit a reference image in the project",
      },
    ],
    async run(input, host) {
      const model = input.model ?? "grok-imagine-image-2.0";
      const body = {
        model,
        prompt: input.prompt,
        // Request base64 so generated images are saved directly in the project rather than relying on temporary URLs.
        response_format: "b64_json",
      };
      if (input.resolution) body.resolution = input.resolution.toLowerCase();
      if (input.aspectRatio) body.aspect_ratio = input.aspectRatio;
      if (input.quality) body.quality = input.quality;

      const isEdit = Array.isArray(input.images) && input.images.length > 0;
      const endpoint = isEdit ? `${API}edits` : `${API}generations`;
      if (isEdit) {
        const refs = [];
        for (const file of input.images) {
          const bytes = await host.read(file);
          const mime = mediaTypeOf(bytes);
          const base64 = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
          refs.push(`data:${mime};base64,${base64}`);
        }
        // xAI takes a list of data URLs for reference-based edits.
        body.image = refs;
      }

      host.progress(isEdit ? "xAI Grok Imagine is editing" : "xAI Grok Imagine is drawing");
      const response = await host.fetch(endpoint, {
        method: "POST",
        headers: { ...KEY, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: host.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        if (response.status === 401) {
          throw new Error("xAI rejected the API key: check it with omg plugin config xai-grok-images apiKey");
        }
        if (response.status === 429) {
          throw new Error(`xAI rate-limited the request (HTTP 429): ${errorDetail(text)}`);
        }
        throw new Error(`xAI HTTP ${response.status}: ${errorDetail(text)}`);
      }

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("xAI returned an unreadable response");
      }

      const item = Array.isArray(parsed?.data) ? parsed.data.find((entry) => entry && (entry.b64_json || entry.url)) : undefined;
      let bytes;
      if (typeof item?.b64_json === "string" && item.b64_json) {
        bytes = Buffer.from(item.b64_json, "base64");
      } else if (typeof item?.url === "string" && item.url.startsWith("https://")) {
        // Fallback for URL responses: unauthenticated fetch (never sends apiKey off api.x.ai).
        const download = await host.fetch(item.url, { signal: host.signal });
        if (!download.ok) {
          throw new Error(`Failed to download xAI image (HTTP ${download.status})`);
        }
        bytes = new Uint8Array(await download.arrayBuffer());
      }
      if (!bytes?.length) {
        throw new Error("xAI returned no image data");
      }

      const ext = EXTENSIONS[mediaTypeOf(bytes)] ?? "png";
      await host.save(`${model}-${Date.now()}.${ext}`, bytes);
      return {
        text: `Generated with xAI ${model}:`,
        data: {
          model,
          ...(input.aspectRatio ? { aspectRatio: input.aspectRatio } : {}),
          ...(input.resolution ? { resolution: input.resolution } : {}),
          ...(input.quality ? { quality: input.quality } : {}),
        },
      };
    },
  },
];
