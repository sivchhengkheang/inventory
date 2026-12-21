import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractStorageObjectId,
  isValidStoredImageValue,
} from "@/lib/image-value";
import {
  buildStorageVirtualPath,
  getKoompiObjectAccessUrl,
  isKoompiStorageConfigured,
  uploadImageToKoompiStorage,
} from "@/lib/koompi-storage";

describe("image-value & KOOMPI Cloud storage client", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("validates stored image values across proxy paths, URLs, and data URLs", () => {
    expect(isValidStoredImageValue("data:image/jpeg;base64,/9j/4AAQ")).toBe(
      true,
    );
    expect(isValidStoredImageValue("/api/storage/file/obj_65d123abc")).toBe(
      true,
    );
    expect(
      isValidStoredImageValue("https://cdn.koompi.cloud/deliveries/proof.jpg"),
    ).toBe(true);

    expect(isValidStoredImageValue("/api/storage/file/../secret")).toBe(false);
    expect(isValidStoredImageValue("javascript:alert(1)")).toBe(false);
    expect(isValidStoredImageValue("not-an-image")).toBe(false);

    expect(extractStorageObjectId("/api/storage/file/obj_65d123abc")).toBe(
      "obj_65d123abc",
    );
    expect(extractStorageObjectId("data:image/jpeg;base64,abc")).toBeNull();
  });

  it("reports storage configuration and builds virtual folder paths", () => {
    delete process.env.KOOMPI_STORAGE_API_KEY;
    expect(isKoompiStorageConfigured()).toBe(false);

    process.env.KOOMPI_STORAGE_API_KEY = "sk_test_key";
    expect(isKoompiStorageConfigured()).toBe(true);

    expect(buildStorageVirtualPath("deliveries")).toBe(
      "koompi-stock/deliveries",
    );
    process.env.KOOMPI_STORAGE_PATH_PREFIX = "/prod-app/";
    expect(buildStorageVirtualPath("service-return")).toBe(
      "prod-app/service-return",
    );
  });

  it("executes 3-step private upload (upload-token -> R2 PUT -> complete) and returns proxy path", async () => {
    process.env.KOOMPI_STORAGE_API_KEY = "sk_test_bucket_key";
    process.env.KOOMPI_STORAGE_URL = "https://api.koompi.cloud/";
    process.env.KOOMPI_STORAGE_VISIBILITY = "private";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploadUrl: "https://r2.example.com/presigned-put",
              objectId: "obj_abc12345",
              key: "koompi-stock/deliveries/proof.jpg",
              expiresIn: 300,
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      );

    globalThis.fetch = fetchMock as typeof fetch;

    const bytes = new Uint8Array([1, 2, 3, 4]);
    const result = await uploadImageToKoompiStorage({
      bytes,
      filename: "proof.jpg",
      contentType: "image/jpeg",
      folder: "deliveries",
    });

    expect(result).toEqual({
      objectId: "obj_abc12345",
      key: "koompi-stock/deliveries/proof.jpg",
      visibility: "private",
      url: "/api/storage/file/obj_abc12345",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [stepAUrl, stepAInit] = fetchMock.mock.calls[0];
    expect(stepAUrl).toBe("https://api.koompi.cloud/api/storage/upload-token");
    expect((stepAInit?.headers as Record<string, string>)["x-api-key"]).toBe(
      "sk_test_bucket_key",
    );
    expect(JSON.parse(String(stepAInit?.body))).toMatchObject({
      filename: "proof.jpg",
      contentType: "image/jpeg",
      size: 4,
      visibility: "private",
      path: "koompi-stock/deliveries",
      conflictResolution: "rename",
    });

    const [stepBUrl, stepBInit] = fetchMock.mock.calls[1];
    expect(stepBUrl).toBe("https://r2.example.com/presigned-put");
    expect(stepBInit?.method).toBe("PUT");
    expect((stepBInit?.headers as Record<string, string>)["x-api-key"]).toBeUndefined();

    const [stepCUrl, stepCInit] = fetchMock.mock.calls[2];
    expect(stepCUrl).toBe("https://api.koompi.cloud/api/storage/complete");
    expect(JSON.parse(String(stepCInit?.body))).toEqual({
      objectId: "obj_abc12345",
    });
  });

  it("resolves CDN url when visibility is public and fetches temporary access urls", async () => {
    process.env.KOOMPI_STORAGE_API_KEY = "sk_test_bucket_key";
    process.env.KOOMPI_STORAGE_VISIBILITY = "public";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              uploadUrl: "https://r2.example.com/presigned-put",
              objectId: "obj_pub987",
              key: "koompi-stock/avatars/me.jpg",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              url: "https://cdn.koompi.cloud/koompi-stock/avatars/me.jpg",
              expiresIn: -1,
              contentType: "image/jpeg",
              filename: "me.jpg",
            },
          }),
          { status: 200 },
        ),
      );

    globalThis.fetch = fetchMock as typeof fetch;

    const result = await uploadImageToKoompiStorage({
      bytes: new Uint8Array([9, 8, 7]),
      filename: "me.jpg",
      contentType: "image/jpeg",
      folder: "avatars",
    });

    expect(result.url).toBe(
      "https://cdn.koompi.cloud/koompi-stock/avatars/me.jpg",
    );

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            url: "https://signed.r2.example.com/obj_priv1?sig=123",
            expiresIn: 600,
          },
        }),
        { status: 200 },
      ),
    );
    const signed = await getKoompiObjectAccessUrl("obj_priv1", 600);
    expect(signed.url).toBe("https://signed.r2.example.com/obj_priv1?sig=123");
  });
});
