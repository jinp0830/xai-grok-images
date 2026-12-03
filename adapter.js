/**
 * xAI Grok Imagine — pictures straight from xAI's own API.
 *
 * The app's own image adapters speak OpenAI (`size`) or OpenRouter (`/images`),
 * and xAI speaks neither: it takes `aspect_ratio` and `resolution` on
 * `POST /v1/images/generations`, and edits on `POST /v1/images/edits`.
 *
 * Runs in the app's media sandbox: no imports, no Node APIs, only `host.fetch`.
 * The key is added by the app (the provider's `auth` block), so it never
 * reaches this file.
 */

const DEFAULT_BASE_URL = "https://api.x.ai/v1";
const QUALITIES = ["low", "medium", "auto"];
const RESOLUTIONS = ["1k", "2k"];

function endpoint(base, path) {
    const root = String(base ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
    return `${root}${path}`;
}

function resolution(value) {
    const normalized = String(value ?? "").trim().toLowerCase();
    return RESOLUTIONS.includes(normalized) ? normalized : undefined;
}

function aspectRatio(value) {
    const normalized = String(value ?? "").trim();
    return normalized && normalized !== "auto" ? normalized : undefined;
}

function quality(value) {
    const normalized = String(value ?? "").trim().toLowerCase();
    return QUALITIES.includes(normalized) ? normalized : undefined;
}

/** xAI answers with an error object; say what it said, without the key. */
function reason(text, status) {
    let detail = String(text ?? "").slice(0, 400);
    try {
        const parsed = JSON.parse(text);
        detail = parsed?.error?.message ?? parsed?.error ?? parsed?.message ?? detail;
    }
    catch {
        // Not JSON: the raw text says enough.
    }
    return `xAI 出图失败（HTTP ${status}）：${String(detail).slice(0, 400)}`;
}

export default {
    image: {
        async start(input, host) {
            const base = input?.modelData?.baseUrl ?? DEFAULT_BASE_URL;
            const references = Array.isArray(input?.references) ? input.references : [];
            const body = {
                model: input.model,
                prompt: String(input.prompt ?? ""),
                // Base64 keeps the picture inside the app: xAI's own URLs are temporary.
                response_format: "b64_json",
            };
            const size = resolution(input.resolution);
            if (size)
                body.resolution = size;
            const ratio = aspectRatio(input.aspectRatio);
            if (ratio)
                body.aspect_ratio = ratio;
            const level = quality(input.params?.quality);
            if (level)
                body.quality = level;

            let url = endpoint(base, "/images/generations");
            if (references.length) {
                url = endpoint(base, "/images/edits");
                // xAI takes one data URL, or a list of them for several references.
                body.image = references.map((reference) => `data:${reference.mediaType};base64,${reference.base64}`);
            }

            const response = await host.fetch(url, { method: "POST", json: body, auth: true });
            const text = await response.text();
            if (!response.ok)
                return { error: reason(text, response.status) };

            let parsed;
            try {
                parsed = JSON.parse(text);
            }
            catch {
                return { error: "xAI 返回的内容无法解析" };
            }
            const data = Array.isArray(parsed?.data) ? parsed.data : [];
            const outputs = data
                .filter((item) => item && typeof item.b64_json === "string" && item.b64_json)
                .map((item) => ({ base64: item.b64_json }));
            if (!outputs.length)
                return { error: "xAI 没有返回图片数据" };
            return { outputs: outputs.slice(0, 1) };
        },
    },
};
