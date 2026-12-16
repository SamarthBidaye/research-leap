require("dotenv").config();
const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { Source, Report, Worker } = require("./models");
const { getColor } = require("./score");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const WORKER_CODE = process.env.WORKER_CODE || "jalsuraksha123";
const recentReportTimes = {};

const TOKEN_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return salt + ":" + hash;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2) {
    return false;
  }
  const salt = parts[0];
  const expectedHex = parts[1];
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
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
  const sig = crypto.createHmac("sha256", WORKER_CODE).update(encoded).digest("base64url");
  return encoded + "." + sig;
}

function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) {
    return null;
  }
  const encoded = parts[0];
  const sig = parts[1];
  const expectedSig = crypto.createHmac("sha256", WORKER_CODE).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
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

function checkWorkerCode(req) {
  const code = req.header("x-worker-code");
  return code && code === WORKER_CODE;
}

function checkWorkerAuth(req) {
  const auth = req.header("authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const payload = verifyToken(auth.slice(7).trim());
    if (payload) {
      return true;
    }
  }
  return checkWorkerCode(req);
}

function buildSourcePayload(sourceDoc, reportsLast48h) {
  const obj = sourceDoc.toObject();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  let isOld = true;
  if (obj.lastTestedAt) {
    const age = Date.now() - new Date(obj.lastTestedAt).getTime();
    if (age <= thirtyDaysMs) {
      isOld = false;
    }
  }

  let shownColor = obj.color || "grey";
  if (isOld) {
    shownColor = "grey";
  }

  const needsVisit = reportsLast48h >= 3;
  if (needsVisit && (shownColor === "green" || shownColor === "grey")) {
    shownColor = "yellow";
  }

  obj.reportsLast48h = reportsLast48h;
  obj.shownColor = shownColor;
  obj.needsVisit = needsVisit;
  return obj;
}

async function getReportCountsLast48h() {
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const reports = await Report.find({ createdAt: { $gte: cutoff } });
  const counts = {};
  for (let i = 0; i < reports.length; i++) {
    const idStr = String(reports[i].source);
    if (!counts[idStr]) {
      counts[idStr] = 0;
    }
    counts[idStr] = counts[idStr] + 1;
  }
  return counts;
}

app.post("/api/worker-check", async function (req, res) {
  if (!checkWorkerCode(req)) {
    return res.status(401).json({ message: "Invalid worker code" });
  }
  return res.json({ ok: true });
});

app.post("/api/workers/register", async function (req, res) {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !email || email.indexOf("@") === -1 || password.length < 4) {
      return res.status(400).json({ message: "Name, valid email, and password (4+ chars) are required" });
    }

    const existing = await Worker.findOne({ email: email });
    if (existing) {
      return res.status(409).json({ message: "Email already registered" });
    }

    const workerDoc = await Worker.create({
      name: name,
      email: email,
      passwordHash: hashPassword(password)
    });

    const token = signToken(workerDoc);
    return res.status(201).json({
      token: token,
      worker: {
        id: workerDoc._id,
        name: workerDoc.name,
        email: workerDoc.email
      }
    });
  } catch (err) {
    return res.status(500).json({ message: "Failed to register worker" });
  }
});

app.post("/api/workers/login", async function (req, res) {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const workerDoc = await Worker.findOne({ email: email });
    if (!workerDoc || !verifyPassword(password, workerDoc.passwordHash)) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const token = signToken(workerDoc);
    return res.json({
      token: token,
      worker: {
        id: workerDoc._id,
        name: workerDoc.name,
        email: workerDoc.email
      }
    });
  } catch (err) {
    return res.status(500).json({ message: "Failed to log in" });
  }
});

app.post("/api/workers/forgot-password", async function (req, res) {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const newPassword = String(req.body.newPassword || "");

    if (!email || newPassword.length < 4) {
      return res.status(400).json({ message: "Email and new password (4+ chars) are required" });
    }

    const workerDoc = await Worker.findOne({ email: email });
    if (!workerDoc) {
      return res.status(404).json({ message: "No account found with that email" });
    }

    workerDoc.passwordHash = hashPassword(newPassword);
    await workerDoc.save();
    return res.json({ ok: true, message: "Password updated. Please log in." });
  } catch (err) {
    return res.status(500).json({ message: "Failed to reset password" });
  }
});

app.get("/api/sources", async function (req, res) {
  try {
    const sources = await Source.find();
    const counts = await getReportCountsLast48h();
    const result = [];
    for (let i = 0; i < sources.length; i++) {
      const idStr = String(sources[i]._id);
      const count = counts[idStr] || 0;
      result.push(buildSourcePayload(sources[i], count));
    }
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ message: "Failed to load sources" });
  }
});

app.get("/api/sources/:id", async function (req, res) {
  try {
    const sourceDoc = await Source.findById(req.params.id);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const reportsLast48h = await Report.countDocuments({
      source: sourceDoc._id,
      createdAt: { $gte: cutoff }
    });
    return res.json(buildSourcePayload(sourceDoc, reportsLast48h));
  } catch (err) {
    return res.status(400).json({ message: "Invalid source id" });
  }
});

app.post("/api/sources", async function (req, res) {
  if (!checkWorkerAuth(req)) {
    return res.status(401).json({ message: "Worker login required" });
  }
  try {
    const name = req.body.name;
    const type = req.body.type;
    const village = req.body.village;
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);

    if (!name || !type || !village || Number.isNaN(lat) || Number.isNaN(lng)) {
      return res.status(400).json({ message: "Missing or invalid source fields" });
    }
    const created = await Source.create({
      name: name,
      type: type,
      village: village,
      lat: lat,
      lng: lng,
      color: "grey",
      reasons: []
    });
    return res.status(201).json(buildSourcePayload(created, 0));
  } catch (err) {
    return res.status(500).json({ message: "Failed to create source" });
  }
});

app.put("/api/sources/:id/test", async function (req, res) {
  if (!checkWorkerAuth(req)) {
    return res.status(401).json({ message: "Worker login required" });
  }
  try {
    const sourceDoc = await Source.findById(req.params.id);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }

    const tds = Number(req.body.tds);
    const ph = Number(req.body.ph);
    const rawAnswers = req.body.answers || {};
    const answers = {
      toilet: Boolean(rawAnswers.toilet),
      cracked: Boolean(rawAnswers.cracked),
      cloudy: Boolean(rawAnswers.cloudy),
      stagnant: Boolean(rawAnswers.stagnant),
      illness: Boolean(rawAnswers.illness)
    };

    if (Number.isNaN(tds) || Number.isNaN(ph)) {
      return res.status(400).json({ message: "TDS and pH must be numbers" });
    }

    const scored = getColor(tds, ph, answers);
    sourceDoc.tds = tds;
    sourceDoc.ph = ph;
    sourceDoc.answers = answers;
    sourceDoc.color = scored.color;
    sourceDoc.reasons = scored.reasons;
    sourceDoc.lastTestedAt = new Date();
    await sourceDoc.save();

    return res.json({ color: scored.color, reasons: scored.reasons });
  } catch (err) {
    return res.status(400).json({ message: "Failed to save test" });
  }
});

app.post("/api/reports", async function (req, res) {
  try {
    const sourceId = req.body.sourceId;
    const issue = req.body.issue;
    const allowedIssues = ["smell", "color", "illness", "other"];

    if (!sourceId || allowedIssues.indexOf(issue) === -1) {
      return res.status(400).json({ message: "Valid sourceId and issue are required" });
    }

    const sourceDoc = await Source.findById(sourceId);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }

    const ip = req.ip || "unknown";
    const key = ip + ":" + String(sourceId);
    const lastTime = recentReportTimes[key] || 0;
    const tenMinutesMs = 10 * 60 * 1000;

    if (Date.now() - lastTime < tenMinutesMs) {
      return res.status(429).json({ message: "Please wait 10 minutes before reporting again" });
    }

    recentReportTimes[key] = Date.now();
    await Report.create({ source: sourceDoc._id, issue: issue });
    return res.status(201).json({ ok: true });
  } catch (err) {
    return res.status(400).json({ message: "Failed to submit report" });
  }
});

mongoose
  .connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/jalsuraksha")
  .then(function () {
    app.listen(PORT, function () {
      console.log("Server running on port " + PORT);
    });
  })
  .catch(function (err) {
    console.error("Mongo connection error:", err.message);
  });
