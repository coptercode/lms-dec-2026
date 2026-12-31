const { AppError } = require('../../../utils/errors');

/**
 * Abstraction placeholder for future S3-compatible object storage (AWS S3, R2, MinIO).
 * Does not call any external services until explicitly wired with an SDK client.
 */
function createS3StorageDriver() {
  const notConfigured = () => {
    throw new AppError(501, 'S3-compatible storage driver is not configured yet');
  };
  return {
    name: 's3',
    async put() { return notConfigured(); },
    async get() { return notConfigured(); },
    async delete() { return notConfigured(); },
  };
}

module.exports = { createS3StorageDriver };
