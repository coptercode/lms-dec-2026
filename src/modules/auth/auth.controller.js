const { asyncHandler } = require('../../utils/errors');
const authService = require('./auth.service');

const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    ...req.body,
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || null,
  });
  res.json({ success: true, data: result });
});

const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refreshSession({
    refreshToken: req.body.refreshToken,
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || null,
  });
  res.json({ success: true, data: result });
});

const logout = asyncHandler(async (req, res) => {
  await authService.logout({
    user: req.user,
    currentSessionId: req.sessionId || null,
    refreshToken: req.body?.refreshToken || null,
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || null,
  });
  res.json({ success: true, message: 'Logged out successfully' });
});

const listSessions = asyncHandler(async (req, res) => {
  const data = await authService.listSessions(req.user.id, req.sessionId || null);
  res.json({ success: true, data });
});

const revokeSession = asyncHandler(async (req, res) => {
  const data = await authService.revokeSession(
    req.user,
    req.params.id,
    req.ip,
    req.get('user-agent') || null
  );
  res.json({ success: true, data });
});

const revokeAllSessions = asyncHandler(async (req, res) => {
  const data = await authService.revokeAllSessions(
    req.user,
    req.ip,
    req.get('user-agent') || null
  );
  res.json({ success: true, data });
});

const register = asyncHandler(async (req, res) => {
  const user = await authService.register(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data: user });
});

const me = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user.id);
  res.json({ success: true, data: user });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(
    req.user.id,
    req.body.currentPassword,
    req.body.newPassword,
    req.ip
  );
  res.json({ success: true, message: 'Password updated successfully' });
});

const requestPasswordReset = asyncHandler(async (req, res) => {
  const data = await authService.requestPasswordReset(req.body.email, req.ip);
  res.json({ success: true, data });
});

const confirmPasswordReset = asyncHandler(async (req, res) => {
  await authService.confirmPasswordReset(req.body.token, req.body.newPassword, req.ip);
  res.json({ success: true, message: 'Password has been set successfully' });
});

const setupMfa = asyncHandler(async (req, res) => {
  const data = await authService.setupMfa(req.user.id, req.ip, req.id);
  res.json({ success: true, data });
});

const enableMfa = asyncHandler(async (req, res) => {
  const data = await authService.enableMfa(req.user.id, req.body.code, req.ip, req.id);
  res.json({ success: true, data });
});

const disableMfa = asyncHandler(async (req, res) => {
  const data = await authService.disableMfa(req.user.id, req.body.currentPassword, req.ip, req.id);
  res.json({ success: true, data });
});

const verifyMfaChallenge = asyncHandler(async (req, res) => {
  const data = await authService.verifyMfaChallenge({
    challengeToken: req.body.challengeToken,
    code: req.body.code,
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || null,
    requestId: req.id,
  });
  res.json({ success: true, data });
});

module.exports = {
  login,
  refresh,
  logout,
  listSessions,
  revokeSession,
  revokeAllSessions,
  setupMfa,
  enableMfa,
  disableMfa,
  verifyMfaChallenge,
  register,
  me,
  changePassword,
  requestPasswordReset,
  confirmPasswordReset,
};
