const path = require('path');
const dotenv = require('dotenv');
const fs = require('fs');

const envPath = path.resolve(__dirname, '../.env.dev');
if (!fs.existsSync(envPath)) {
  console.error('Missing .env.dev. Aborting safe local dev startup.');
  process.exit(1);
}

const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
const dbName = ((parsed.DATABASE_URL || '').match(/\/([^/?]+)(\?|$)/) || [])[1];
if (dbName !== 'lms_dev') {
  console.error(`Refusing to start local dev against "${dbName}". Expected "lms_dev".`);
  process.exit(1);
}

process.env.ENV_FILE = envPath;
console.log('[dev:local] Safe target verified: lms_dev');
require('../src/server');
