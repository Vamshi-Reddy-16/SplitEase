const express = require("express");
const Group = require("../models/Group");
const Expense = require("../models/Expense");
const { validateExpenseInput, validateExpenseMembership } = require("../lib/validation");

function createExpensesRouter(GroupModel = Group, ExpenseModel = Expense) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const filter = req.query.groupName ? { groupName: req.query.groupName } : {};
      res.json(await ExpenseModel.find(filter).sort({ createdAt: 1 }));
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  router.post("/", async (req, res) => {
    try {
      const validation = validateExpenseInput(req.body);
      if (validation.error) return res.status(400).json({ message: validation.error });
      const { groupName, description, amount, payer, splitAmong } = validation.value;
      const group = await GroupModel.findOne({ name: groupName });

      if (!group) return res.status(404).json({ message: "Group not found." });
      const membershipValidation = validateExpenseMembership(
        { groupName, description, amount, payer, splitAmong },
        group
      );
      if (membershipValidation.error) return res.status(400).json({ message: membershipValidation.error });

      res.status(201).json(
        await ExpenseModel.create({
          groupName,
          description: description.trim(),
          amount,
          payer,
          splitAmong,
        })
      );
    } catch {
      res.status(400).json({ message: "Could not create expense." });
    }
  });

  return router;
}

module.exports = createExpensesRouter();
module.exports.createExpensesRouter = createExpensesRouter;
