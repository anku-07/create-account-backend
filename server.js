require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('./src/config/db');
const getTransferLimits = require('./src/config/transferLimits');
const createApp = require('./src/app');
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  getTransferLimits();
  await connectDB();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  createApp().listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer().catch((error) => {
  console.error(`Server startup failed: ${error.message}`);
  process.exit(1);
});
