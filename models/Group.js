const mongoose = require("mongoose");

const Group = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    members: {
      type: [String],
      required: true,
      validate: (v) => v.length >= 2,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Group", Group);
