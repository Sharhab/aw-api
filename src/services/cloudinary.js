const crypto = require("crypto");

function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    const error = new Error(
      "Image uploads are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
    );
    error.status = 503;
    throw error;
  }

  return { cloudName, apiKey, apiSecret };
}

function createSignature(params, apiSecret) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return crypto
    .createHash("sha1")
    .update(payload + apiSecret)
    .digest("hex");
}

async function uploadImageToCloudinary(file) {
  if (!file?.buffer || !file.mimetype) {
    const error = new Error("A valid image file is required");
    error.status = 400;
    throw error;
  }

  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = process.env.CLOUDINARY_FOLDER || "aw-delivery";

  const signedParams = { folder, timestamp };
  const signature = createSignature(signedParams, apiSecret);

  const form = new FormData();
  form.append(
    "file",
    new Blob([file.buffer], { type: file.mimetype }),
    file.originalname || "upload"
  );
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("signature", signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: "POST",
      body: form,
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.secure_url || !result.public_id) {
    const providerMessage =
      result?.error?.message || "Cloudinary rejected the image upload";
    const error = new Error(providerMessage);
    error.status = response.status >= 400 && response.status < 500 ? 400 : 502;
    throw error;
  }

  return {
    url: result.secure_url,
    publicId: result.public_id,
    size: result.bytes,
    format: result.format,
  };
}

module.exports = { uploadImageToCloudinary };
