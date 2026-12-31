const env = require('../../../config/env');
const { createLocalStorageDriver } = require('./localStorage');
const { createS3StorageDriver } = require('./s3Storage');

function getStorageDriver(driverName = env.storageDriver) {
  if (driverName === 's3') {
    return createS3StorageDriver();
  }
  return createLocalStorageDriver(env.fileStorageDir);
}

module.exports = {
  getStorageDriver,
  createLocalStorageDriver,
  createS3StorageDriver,
};
