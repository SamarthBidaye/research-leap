const express = require("express");
const { Worker } = require("../models");
const {
  hashPassword,
  verifyPassword,
  signToken,
  isValidWorkerCode
} = require("../middleware/auth");

const router = express.Router();

router.post("/worker-check", function (req, res) {
  if (!isValidWorkerCode(req)) {
    return res.status(401).json({ message: "Invalid worker code" });
  }
  return res.json({ ok: true });
});

router.post("/workers/register", async function (req, res) {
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

    return res.status(201).json({
      token: signToken(workerDoc),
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

router.post("/workers/login", async function (req, res) {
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

    return res.json({
      token: signToken(workerDoc),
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

router.post("/workers/forgot-password", async function (req, res) {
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

module.exports = router;
