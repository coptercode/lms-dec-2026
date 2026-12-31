const env = require('./config/env');
const app = require('./app');

const server = app.listen(env.port, () => {
  console.log(`LMS backend listening on port ${env.port} (${env.nodeEnv})`);
});

module.exports = server;
