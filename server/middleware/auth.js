const crypto = require("crypto");

const WORKER_CODE = process.env.WORKER_CODE || "jalsuraksha123";
const TOKEN_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash || "").split(":");
  if (parts.length !== 2) {
    return false;
  }
  const actualBuf = crypto.scryptSync(password, parts[0], 64);
  const expectedBuf = Buffer.from(parts[1], "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function signToken(workerDoc) {
  const payload = {
    id: String(workerDoc._id),
    name: workerDoc.name,
    email: workerDoc.email,
    exp: Date.now() + TOKEN_EXPIRY_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", WORKER_CODE).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) {
    return null;
  }
  const encoded = parts[0];
  const expectedSig = crypto.createHmac("sha256", WORKER_CODE).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(parts[1]);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch (err) {
    return null;
  }
}

function isValidWorkerCode(req) {
  const code = req.header("x-worker-code");
  return Boolean(code && code === WORKER_CODE);
}

function requireWorkerAuth(req, res, next) {
  const authHeader = req.header("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const workerPayload = verifyToken(authHeader.slice(7).trim());
    if (workerPayload) {
      req.worker = workerPayload;
      return next();
    }
  }
  if (isValidWorkerCode(req)) {
    return next();
  }
  return res.status(401).json({ message: "Worker login required" });
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  isValidWorkerCode,
  requireWorkerAuth
};
