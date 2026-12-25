const { createApp } = require("../app");

function memoryModel() {
  const records = [];
  return {
    async create(value) {
      const record = { ...value, _id: String(records.length + 1), createdAt: new Date().toISOString() };
      records.push(record);
      return record;
    },
    find(filter = {}) {
      return {
        sort: async () =>
          records.filter((record) => Object.entries(filter).every(([key, value]) => record[key] === value)),
      };
    },
    async findOne(filter) {
      return records.find((record) => Object.entries(filter).every(([key, value]) => record[key] === value)) || null;
    },
  };
}

const groups = memoryModel();
const expenses = memoryModel();
const app = createApp({
  config: { corsOrigins: ["http://127.0.0.1:4173"] },
  groupModel: groups,
  expenseModel: expenses,
});
app.listen(Number(process.env.PORT || 4173), "127.0.0.1", () =>
  console.log("SplitEase isolated browser test server ready")
);
