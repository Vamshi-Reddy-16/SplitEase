const mongoose = require("mongoose");

const Expense = new mongoose.Schema(
  {
    groupName: { type: String, required: true },
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
    payer: { type: String, required: true },
    splitAmong: {
      type: [String],
      required: true,
      validate: (v) => v.length >= 1,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Expense", Expense);
