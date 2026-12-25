const express = require("express");
const Group = require("../models/Group");
const { validateGroupInput } = require("../lib/validation");

function createGroupsRouter(GroupModel = Group) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      res.json(await GroupModel.find().sort({ createdAt: -1 }));
    } catch (e) {
      res.status(500).json({ message: e.message });
    }
  });

  router.post("/", async (req, res) => {
    try {
      const validation = validateGroupInput(req.body);
      if (validation.error) return res.status(400).json({ message: validation.error });
      const { name, members } = validation.value;

      res.status(201).json(await GroupModel.create({ name, members }));
    } catch (e) {
      res.status(e.code === 11000 ? 409 : 400).json({
        message: e.code === 11000 ? "Group name already exists." : "Could not create group.",
      });
    }
  });

  return router;
}

module.exports = createGroupsRouter();
module.exports.createGroupsRouter = createGroupsRouter;
