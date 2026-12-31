const { asyncHandler } = require('../../utils/errors');
const boardsService = require('./boards.service');

const listBoards = asyncHandler(async (req, res) => {
  const includeGrades = req.query.includeGrades === 'true';
  const data = await boardsService.listBoards({ includeGrades });
  res.json({ success: true, data });
});

const createBoard = asyncHandler(async (req, res) => {
  const data = await boardsService.createBoard(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateBoard = asyncHandler(async (req, res) => {
  const data = await boardsService.updateBoard(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const listGrades = asyncHandler(async (req, res) => {
  const data = await boardsService.listGrades(req.params.boardId);
  res.json({ success: true, data });
});

const createGrade = asyncHandler(async (req, res) => {
  const data = await boardsService.createGrade(req.params.boardId, req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const listExamPatterns = asyncHandler(async (req, res) => {
  const data = await boardsService.listExamPatterns(req.query, req.user);
  res.json({ success: true, data });
});

const createExamPattern = asyncHandler(async (req, res) => {
  const data = await boardsService.createExamPattern(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data });
});

const updateExamPattern = asyncHandler(async (req, res) => {
  const data = await boardsService.updateExamPattern(req.params.id, req.body, req.user, req.ip);
  res.json({ success: true, data });
});

const deleteExamPattern = asyncHandler(async (req, res) => {
  await boardsService.deleteExamPattern(req.params.id, req.user, req.ip);
  res.json({ success: true, message: 'Exam pattern deleted' });
});

module.exports = {
  listBoards,
  createBoard,
  updateBoard,
  listGrades,
  createGrade,
  listExamPatterns,
  createExamPattern,
  updateExamPattern,
  deleteExamPattern,
};
