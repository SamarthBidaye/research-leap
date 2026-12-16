const mongoose = require("mongoose");

function connectDatabase() {
  const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/jalsuraksha";
  return mongoose.connect(mongoUri);
}

module.exports = { connectDatabase };
