import assert from "node:assert/strict";
import {isAbsolute, resolve} from "node:path";
import test from "node:test";
//
import {SmpImageSourceValidator} from "./smp-image-source-validator.class.js";

test("validates absolute image paths", () => {
    const imagePath = resolve("image.png");

    assert.equal(SmpImageSourceValidator.validateImagePath(imagePath), imagePath);
    assert.equal(isAbsolute(SmpImageSourceValidator.validateImagePath(imagePath)), true);
    assert.throws(() => SmpImageSourceValidator.validateImagePath("image.png"), /absolute file path/);
    assert.throws(() => SmpImageSourceValidator.validateImagePath(`${imagePath}\0invalid`), /absolute file path/);
});

test("accepts HTTP(S) image URLs and rejects malformed or unsafe URLs", () => {
    assert.equal(SmpImageSourceValidator.validateImageUrl("https://example.com/image.png").protocol, "https:");
    assert.equal(SmpImageSourceValidator.validateImageUrl("http://example.com/image.png").protocol, "http:");
    assert.throws(() => SmpImageSourceValidator.validateImageUrl("not a URL"), /valid HTTP\(S\) URL/);
    assert.throws(() => SmpImageSourceValidator.validateImageUrl("file:///tmp/image.png"), /valid HTTP\(S\) URL/);
    assert.throws(() => SmpImageSourceValidator.validateImageUrl("https://user:pass@example.com/image.png"), /without credentials/);
});

test("reads bounded image responses and rejects non-image or oversized responses", async () => {
    const image = await SmpImageSourceValidator.readImageResponse(new Response(Buffer.from([1, 2, 3]), {
        headers: {"content-type": "image/png"}
    }));

    assert.deepEqual(image, Buffer.from([1, 2, 3]));
    await assert.rejects(
        SmpImageSourceValidator.readImageResponse(new Response("not an image", {
            headers: {"content-type": "text/plain"}
        })),
        /image content type/
    );
    await assert.rejects(
        SmpImageSourceValidator.readImageResponse(new Response(null, {
            headers: {"content-type": "image/png"}
        })),
        /empty response/
    );
    await assert.rejects(
        SmpImageSourceValidator.readImageResponse(new Response(null, {
            headers: {
                "content-type": "image/png",
                "content-length": String(SmpImageSourceValidator.MAX_IMAGE_BYTES + 1)
            }
        })),
        /too large/
    );
    await assert.rejects(
        SmpImageSourceValidator.readImageResponse(new Response(new Uint8Array(SmpImageSourceValidator.MAX_IMAGE_BYTES + 1), {
            headers: {"content-type": "image/png"}
        })),
        /too large/
    );
});