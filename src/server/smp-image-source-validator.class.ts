import {isAbsolute} from "node:path";

export class SmpImageSourceValidator {
    // ───────────────────────────────
    // 🟩 PUBLIC STATIC FIELDS
    // ───────────────────────────────
    static readonly MAX_IMAGE_BYTES = 9 * 1024 * 1024;

    // ───────────────────────────────
    // 🟩 PUBLIC STATIC METHODS
    // ───────────────────────────────
    static async readImageResponse(response: Response): Promise<Buffer> {
        const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        if (!contentType?.startsWith("image/")) {
            throw new Error("imageUrl must return an image content type");
        }

        const contentLength = Number(response.headers.get("content-length"));
        if (Number.isFinite(contentLength) && contentLength > this.MAX_IMAGE_BYTES) {
            throw new Error("Image is too large to send over the relay (~9MB binary max); downscale it first");
        }

        const imageBuffer = await this._readBoundedResponse(response);
        if (imageBuffer.byteLength === 0) {
            throw new Error("imageUrl returned an empty image");
        }

        return imageBuffer;
    }

    static validateImagePath(imagePath: string): string {
        if (!imagePath || imagePath.includes("\0") || !isAbsolute(imagePath)) {
            throw new Error("imagePath must be an absolute file path");
        }

        return imagePath;
    }

    static validateImageUrl(imageUrl: string): URL {
        let url: URL;
        try {
            url = new URL(imageUrl);
        }
        catch {
            throw new Error("imageUrl must be a valid HTTP(S) URL");
        }

        if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
            throw new Error("imageUrl must be a valid HTTP(S) URL without credentials");
        }

        return url;
    }

    // ───────────────────────────────
    // 🟥 PRIVATE STATIC METHODS
    // ───────────────────────────────
    private static async _readBoundedResponse(response: Response): Promise<Buffer> {
        const reader = response.body?.getReader();
        if (!reader) {
            throw new Error("imageUrl returned an empty response");
        }

        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        while (true) {
            const {done, value} = await reader.read();
            if (done) {
                break;
            }

            totalBytes += value.byteLength;
            if (totalBytes > this.MAX_IMAGE_BYTES) {
                await reader.cancel().catch(() => undefined);
                throw new Error("Image is too large to send over the relay (~9MB binary max); downscale it first");
            }

            chunks.push(value);
        }

        return Buffer.concat(chunks, totalBytes);
    }
}